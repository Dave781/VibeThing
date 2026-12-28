// Car Thing controller: native macOS helper.
// Reads one JSON command per line on stdin, writes one JSON reply per line on stdout.
#import <Cocoa/Cocoa.h>
#import <CoreAudio/CoreAudio.h>
#import <AudioToolbox/AudioToolbox.h>
#import <IOKit/hid/IOHIDManager.h>
#import <IOKit/usb/IOUSBLib.h>
#import <IOKit/IOCFPlugIn.h>
#import <CoreMediaIO/CMIOHardware.h>

#define JS(x) ((x) ? @YES : @NO) // a real true or false in the JSON, not 1 or 0

#pragma mark - Volume

#define GLOBAL kAudioObjectPropertyScopeGlobal
#define OUTPUT kAudioDevicePropertyScopeOutput
#define VOLUME kAudioHardwareServiceDeviceProperty_VirtualMainVolume
static AudioObjectPropertyAddress addr(AudioObjectPropertySelector sel, AudioObjectPropertyScope scope) {
  return (AudioObjectPropertyAddress){ sel, scope, kAudioObjectPropertyElementMain };
}
static UInt32 audioNumber(AudioObjectID d, AudioObjectPropertySelector sel, AudioObjectPropertyScope scope) {
  AudioObjectPropertyAddress a = addr(sel, scope); UInt32 v = 0, s = sizeof v; AudioObjectGetPropertyData(d, &a, 0, NULL, &s, &v); return v;
}
static AudioDeviceID defaultDevice(BOOL input) {
  return audioNumber(kAudioObjectSystemObject, input ? kAudioHardwarePropertyDefaultInputDevice : kAudioHardwarePropertyDefaultOutputDevice, GLOBAL);
}
static NSDictionary *outputState(void) {
  AudioDeviceID d = defaultDevice(NO); NSMutableDictionary *r = [NSMutableDictionary dictionary];
  AudioObjectPropertyAddress vol = addr(VOLUME, OUTPUT), mute = addr(kAudioDevicePropertyMute, OUTPUT); Float32 v = 0; UInt32 s = sizeof v;
  if (AudioObjectHasProperty(d, &vol) && !AudioObjectGetPropertyData(d, &vol, 0, NULL, &s, &v)) r[@"volume"] = @((int)lroundf(v * 100));
  if (AudioObjectHasProperty(d, &mute)) r[@"muted"] = JS(audioNumber(d, kAudioDevicePropertyMute, OUTPUT));
  return r;
}
static BOOL setOutput(AudioObjectPropertySelector sel, const void *value) { // volume and mute are both four bytes
  AudioDeviceID d = defaultDevice(NO); AudioObjectPropertyAddress a = addr(sel, OUTPUT);
  return AudioObjectHasProperty(d, &a) && !AudioObjectSetPropertyData(d, &a, 0, NULL, 4, value);
}

#pragma mark - Litra Glow (HID, protocol per litra-rs 3.3.0)

static IOHIDManagerRef hid; static uint8_t inBuf[64], lastIn[64]; static BOOL gotIn; static uint8_t wantFn;
static IOHIDDeviceRef litraRegistered;
static void onReport(void *c, IOReturn r, void *s, IOHIDReportType t, uint32_t rid, uint8_t *rep, CFIndex len) {
  if (len >= 6 && rep[2] == 0x04 && rep[3] == wantFn) { memcpy(lastIn, rep, MIN(len, 64)); gotIn = YES; }
}
static IOHIDDeviceRef litra(void) {
  if (!hid) {
    hid = IOHIDManagerCreate(kCFAllocatorDefault, 0);
    IOHIDManagerSetDeviceMatching(hid, (__bridge CFDictionaryRef)@{ @kIOHIDVendorIDKey: @0x046d, @kIOHIDProductIDKey: @0xc900 });
    IOHIDManagerScheduleWithRunLoop(hid, CFRunLoopGetMain(), kCFRunLoopDefaultMode);
    IOHIDManagerOpen(hid, 0);
  }
  CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0, true);
  NSSet *set = CFBridgingRelease(IOHIDManagerCopyDevices(hid));
  IOHIDDeviceRef d = (__bridge IOHIDDeviceRef)set.anyObject;
  if (d && d != litraRegistered) { IOHIDDeviceRegisterInputReportCallback(d, inBuf, sizeof inBuf, onReport, NULL); litraRegistered = d; }
  if (!d) litraRegistered = NULL;
  return d;
}
static IOReturn litraSend(uint8_t fn, uint8_t a, uint8_t b) {
  IOHIDDeviceRef d = litra(); if (!d) return kIOReturnNoDevice;
  uint8_t m[20] = { 0x11, 0xff, 0x04, fn, a, b };
  return IOHIDDeviceSetReport(d, kIOHIDReportTypeOutput, 0x11, m, sizeof m);
}
static int litraAsk(uint8_t fn, BOOL wide) {
  wantFn = fn; gotIn = NO;
  if (litraSend(fn, 0, 0) != kIOReturnSuccess) return -1;
  CFAbsoluteTime end = CFAbsoluteTimeGetCurrent() + 0.4;
  while (!gotIn && CFAbsoluteTimeGetCurrent() < end) CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.02, true);
  if (!gotIn) return -1;
  return wide ? lastIn[4] * 256 + lastIn[5] : lastIn[4];
}
static NSDictionary *litraState(void) {
  if (!litra()) return @{ @"connected": @NO };
  int on = litraAsk(0x01, NO), b = litraAsk(0x31, YES), t = litraAsk(0x81, YES);
  return on < 0 ? @{ @"connected": @YES } : @{ @"connected": @YES, @"on": JS(on == 1), @"brightness": @(b), @"temperature": @(t) };
}

#pragma mark - C920 webcam (standard USB Video Class controls)

static IOUSBDeviceInterface187 **camDev; static io_service_t camSvc; static int camCT = -1, camPU = -1, camIface = 0;
static BOOL camOpen(void) {
  CFMutableDictionaryRef q = IOServiceMatching("IOUSBHostDevice");
  CFDictionarySetValue(q, CFSTR("idVendor"), (__bridge CFNumberRef)@0x046d); CFDictionarySetValue(q, CFSTR("idProduct"), (__bridge CFNumberRef)@0x08e5);
  io_service_t s = IOServiceGetMatchingService(kIOMainPortDefault, q);
  if (!s) { if (camDev) { (*camDev)->Release(camDev); camDev = NULL; camSvc = 0; } return NO; }
  if (camDev && IOObjectIsEqualTo(s, camSvc)) { IOObjectRelease(s); return YES; }
  if (camDev) { (*camDev)->Release(camDev); camDev = NULL; }
  camSvc = s; IOCFPlugInInterface **pl = NULL; SInt32 score;
  if (IOCreatePlugInInterfaceForService(s, kIOUSBDeviceUserClientTypeID, kIOCFPlugInInterfaceID, &pl, &score) || !pl) return NO;
  (*pl)->QueryInterface(pl, CFUUIDGetUUIDBytes(kIOUSBDeviceInterfaceID187), (LPVOID *)&camDev); (*pl)->Release(pl);
  if (!camDev) return NO;
  IOUSBConfigurationDescriptorPtr cfg = NULL; camCT = camPU = -1;
  if ((*camDev)->GetConfigurationDescriptorPtr(camDev, 0, &cfg) || !cfg) return NO;
  uint8_t *p = (uint8_t *)cfg, *e = p + USBToHostWord(cfg->wTotalLength); BOOL vc = NO;
  while (p + 2 < e && p[0] >= 2) {
    if (p[1] == 0x04) { vc = p[5] == 0x0e && p[6] == 0x01; if (vc) camIface = p[2]; }
    else if (vc && p[1] == 0x24 && p[2] == 0x02 && (p[4] | p[5] << 8) == 0x0201) camCT = p[3];
    else if (vc && p[1] == 0x24 && p[2] == 0x05) camPU = p[3];
    p += p[0];
  }
  return camCT >= 0;
}
static IOReturn camReq(uint8_t req, BOOL set, int unit, int ctrl, void *buf, int len) {
  IOUSBDevRequestTO r = { .bmRequestType = set ? 0x21 : 0xa1, .bRequest = req, .wValue = ctrl << 8, .wIndex = unit << 8 | camIface,
                          .wLength = len, .pData = buf, .noDataTimeout = 500, .completionTimeout = 500 };
  return (*camDev)->DeviceRequestTO(camDev, &r);
}
// name -> unit (0 camera terminal, 1 processing unit), selector, byte length
static NSDictionary *camControls(void) {
  return @{ @"zoom": @[@0, @0x0b, @2], @"autofocus": @[@0, @0x08, @1],
            @"brightness": @[@1, @0x02, @2], @"contrast": @[@1, @0x03, @2], @"autowhite": @[@1, @0x0b, @1] };
}
static NSDictionary *camState(void) {
  if (!camOpen()) return @{ @"connected": @NO };
  NSMutableDictionary *r = [@{ @"connected": @YES } mutableCopy];
  [camControls() enumerateKeysAndObjectsUsingBlock:^(NSString *k, NSArray *c, BOOL *stop) {
    int unit = [c[0] intValue] ? camPU : camCT, len = [c[2] intValue]; uint8_t reqs[] = { 0x81, 0x82, 0x83 }; int out[3] = { 0 }; int n = len == 1 ? 1 : 3;
    for (int i = 0; i < n; i++) {
      int16_t v = 0; IOReturn e = camReq(reqs[i], NO, unit, [c[1] intValue], &v, len);
      if (e) { r[k] = @{ @"error": [NSString stringWithFormat:@"0x%x", e] }; return; }
      out[i] = v;
    }
    r[k] = n == 1 ? @{ @"value": @(out[0]) } : @{ @"value": @(out[0]), @"min": @(out[1]), @"max": @(out[2]) };
  }];
  return r;
}
static BOOL camSet(NSString *k, int value) {
  NSArray *c = camControls()[k]; if (!c || !camOpen()) return NO;
  int16_t v = value; return camReq(0x01, YES, [c[0] intValue] ? camPU : camCT, [c[1] intValue], &v, [c[2] intValue]) == kIOReturnSuccess;
}

#pragma mark - Reading and pressing app buttons (Accessibility)

#define ZOOM @"us.zoom.xos"
#define TEAMS @"com.microsoft.teams2"
#define ZOOMMIC @"^(un)?mute( my)? audio$"
#define ZOOMCAM @"^(start|stop) video$"
#define ZOOMHAND @"^[^a-z]*(raise|lower) (my |your )?hand(,.*)?$"

static BOOL matches(NSString *s, NSString *re) {
  return s && [s rangeOfString:re options:NSRegularExpressionSearch | NSCaseInsensitiveSearch].location != NSNotFound;
}
static BOOL waitFor(double seconds, BOOL (^ready)(void)) {
  for (CFAbsoluteTime end = CFAbsoluteTimeGetCurrent() + seconds; CFAbsoluteTimeGetCurrent() < end; usleep(100000)) if (ready()) return YES;
  return ready();
}
static NSRunningApplication *appFor(NSString *bundle) { return [NSRunningApplication runningApplicationsWithBundleIdentifier:bundle].firstObject; }
static id axApp(NSString *bundle, float timeout) {
  NSRunningApplication *app = appFor(bundle); if (!app) return nil;
  AXUIElementRef e = AXUIElementCreateApplication(app.processIdentifier); AXUIElementSetMessagingTimeout(e, timeout); return CFBridgingRelease(e);
}
static id ax(id e, CFStringRef name) {
  CFTypeRef v = NULL; return !e || AXUIElementCopyAttributeValue((__bridge AXUIElementRef)e, name, &v) ? nil : CFBridgingRelease(v);
}
static NSString *axLabel(id e) {
  for (NSString *a in @[@"AXDescription", @"AXTitle"]) { id v = ax(e, (__bridge CFStringRef)a); if ([v isKindOfClass:NSString.class] && [v length]) return v; }
  return nil;
}
static BOOL press(id e) { return e && AXUIElementPerformAction((__bridge AXUIElementRef)e, kAXPressAction) == kAXErrorSuccess; }
// Visits an app's elements, windows first, until `visit` says stop. Returns NO if time ran out first.
static BOOL walk(NSString *bundle, double seconds, BOOL (^visit)(id e, NSString *role)) {
  id app = axApp(bundle, 0.5); if (!app) return YES;
  AXUIElementSetAttributeValue((__bridge AXUIElementRef)app, CFSTR("AXManualAccessibility"), kCFBooleanTrue); // asks web-based apps to publish their buttons
  NSMutableArray *q = [NSMutableArray arrayWithArray:ax(app, kAXWindowsAttribute) ?: @[]];
  for (id k in ax(app, kAXChildrenAttribute)) if (![q containsObject:k] && ![ax(k, kAXRoleAttribute) isEqual:@"AXMenuBar"]) [q addObject:k];
  CFAbsoluteTime end = CFAbsoluteTimeGetCurrent() + seconds;
  for (NSUInteger i = 0; i < q.count; i++) {
    if (CFAbsoluteTimeGetCurrent() >= end) return NO;
    if (visit(q[i], ax(q[i], kAXRoleAttribute) ?: @"")) return YES;
    id kids = ax(q[i], kAXChildrenAttribute); if ([kids isKindOfClass:NSArray.class]) [q addObjectsFromArray:kids];
  }
  return YES;
}

#pragma mark - Teams

// Only whole-label matches, so "Mute all" or "Mute conversation" can never be pressed.
static NSString *classify(NSString *l) {
  if (matches(l, @"^(un)?mute( mic(rophone)?)?( \\(.*\\))?$")) return @"mic";
  if (matches(l, @"^(turn (your )?(camera|video) (on|off)|(start|stop) video)( \\(.*\\))?$")) return @"cam";
  if (matches(l, @"^(raise|lower) (your )?hand( \\(.*\\))?$")) return @"hand";
  if (matches(l, @"^leave( meeting| call)?( \\(.*\\))?$")) return @"leave";
  return nil;
}
static NSDictionary *findButtons(NSString *bundle, double seconds) {
  NSMutableDictionary *found = [NSMutableDictionary dictionary]; NSArray *roles = @[@"AXButton", @"AXCheckBox", @"AXMenuButton", @"AXPopUpButton"];
  walk(bundle, seconds, ^BOOL(id e, NSString *role) {
    NSString *k = [roles containsObject:role] ? classify(axLabel(e)) : nil; if (k && !found[k]) found[k] = e;
    return found.count == 4;
  });
  return found;
}
static NSDictionary *teamsButtons;
static NSDictionary *teamsState(BOOL rescan) {
  if (!appFor(TEAMS)) { teamsButtons = nil; return @{ @"running": @NO }; }
  if (![classify(axLabel(teamsButtons[@"mic"])) isEqual:@"mic"]) teamsButtons = rescan ? findButtons(TEAMS, 1.5) : nil;
  NSString *mic = axLabel(teamsButtons[@"mic"]), *cam = axLabel(teamsButtons[@"cam"]), *hand = axLabel(teamsButtons[@"hand"]);
  NSMutableDictionary *r = [@{ @"running": @YES, @"inCall": JS(mic && teamsButtons[@"leave"]) } mutableCopy]; // a Leave button is what makes it a call
  if (mic) r[@"muted"] = JS(matches(mic, @"^unmute"));
  if (cam) r[@"camera"] = JS(matches(cam, @"off|^stop"));
  if (hand) r[@"hand"] = JS(matches(hand, @"^lower"));
  return r;
}

#pragma mark - Zoom

static NSArray *zoomMenu(void) { // the items in its Meeting menu
  for (id top in ax(ax(axApp(ZOOM, 1.0), kAXMenuBarAttribute), kAXChildrenAttribute))
    if ([ax(top, kAXTitleAttribute) isEqual:@"Meeting"]) return ax([ax(top, kAXChildrenAttribute) firstObject], kAXChildrenAttribute);
  return nil;
}
static BOOL zoomMenuPress(NSString *re) {
  for (id it in zoomMenu()) if (matches(ax(it, kAXTitleAttribute), re) && [ax(it, kAXEnabledAttribute) boolValue]) return press(it);
  return NO;
}
static id zoomButton(NSString *re, double seconds) { // first button whose whole label matches
  __block id hit = nil; walk(ZOOM, seconds, ^BOOL(id e, NSString *role) { if ([role isEqual:@"AXButton"] && matches(axLabel(e), re)) hit = e; return hit != nil; }); return hit;
}
static void zoomKey(CGKeyCode key, CGEventFlags flags) {
  for (int down = 1; down >= 0; down--) { CGEventRef e = CGEventCreateKeyboardEvent(NULL, key, down); CGEventSetFlags(e, flags); CGEventPostToPid(appFor(ZOOM).processIdentifier, e); CFRelease(e); }
}
static BOOL zoomHand(void) { // Zoom keeps this inside its React menu
  __block id hand = zoomButton(ZOOMHAND, 1); if (hand) return press(hand);
  id react = zoomButton(@"^react$", 1); if (!press(react)) return NO;
  if (waitFor(1.2, ^BOOL { return (hand = zoomButton(ZOOMHAND, 0.5)) != nil; })) return press(hand);
  press(react); return NO;
}
static NSDictionary *zoomState(BOOL checkHand) {
  static BOOL handUp; // Zoom shows a "Lower hand" button while your hand is raised
  if (!appFor(ZOOM)) return @{ @"running": @NO };
  NSMutableDictionary *r = [@{ @"running": @YES, @"inCall": @NO } mutableCopy];
  for (id it in zoomMenu()) {
    NSString *t = ax(it, kAXTitleAttribute);
    if (matches(t, ZOOMMIC)) { r[@"inCall"] = @YES; r[@"muted"] = JS(matches(t, @"^unmute")); }
    if (matches(t, ZOOMCAM)) r[@"camera"] = JS(matches(t, @"^stop"));
  }
  if (![r[@"inCall"] boolValue]) handUp = NO; else if (checkHand) handUp = zoomButton(@"^[^a-z]*lower (my |your )?hand(,.*)?$", 0.5) != nil;
  r[@"hand"] = JS(handUp);
  return r;
}
static BOOL callAction(NSString *app, NSString *what) {
  if ([app isEqual:@"teams"]) { if (!teamsButtons[what]) teamsButtons = findButtons(TEAMS, 1.5); return press(teamsButtons[what]); }
  if ([what isEqual:@"mic"]) return zoomMenuPress(ZOOMMIC);
  if ([what isEqual:@"cam"]) return zoomMenuPress(ZOOMCAM);
  if ([what isEqual:@"hand"]) return zoomHand();
  if (![what isEqual:@"leave"] || !appFor(ZOOM)) return NO;
  // Command-W opens Zoom's own leave prompt. Then press only "Leave", never "End for all".
  [appFor(ZOOM) activateWithOptions:0]; zoomKey(13, kCGEventFlagMaskCommand); usleep(700000); return press(findButtons(ZOOM, 1.0)[@"leave"]);
}
static BOOL mediaKey(int key) { // 16 play/pause, 17 next, 18 previous
  for (int down = 1; down >= 0; down--) {
    NSEvent *e = [NSEvent otherEventWithType:NSEventTypeSystemDefined location:NSZeroPoint modifierFlags:down ? 0xa00 : 0xb00 timestamp:0
      windowNumber:0 context:nil subtype:8 data1:(key << 16) | ((down ? 0xa : 0xb) << 8) data2:-1];
    CGEventPost(kCGHIDEventTap, e.CGEvent);
  }
  return YES;
}

#pragma mark - Choosing a microphone or camera

static NSString *audioText(AudioDeviceID d, AudioObjectPropertySelector sel) { // name or uid
  AudioObjectPropertyAddress a = addr(sel, GLOBAL); CFStringRef v = NULL; UInt32 s = sizeof v;
  return AudioObjectGetPropertyData(d, &a, 0, NULL, &s, &v) ? nil : CFBridgingRelease(v);
}
static NSArray *microphones(void) { // leaves out the loopback devices that call apps install for themselves
  AudioObjectPropertyAddress a = addr(kAudioHardwarePropertyDevices, GLOBAL), in = addr(kAudioDevicePropertyStreams, kAudioDevicePropertyScopeInput);
  AudioDeviceID d[64]; UInt32 size = sizeof d; if (AudioObjectGetPropertyData(kAudioObjectSystemObject, &a, 0, NULL, &size, d)) return @[];
  NSMutableArray *out = [NSMutableArray array];
  for (UInt32 i = 0; i < size / sizeof *d; i++) {
    UInt32 n = 0; AudioObjectGetPropertyDataSize(d[i], &in, 0, NULL, &n);
    if (!n || audioNumber(d[i], kAudioDevicePropertyTransportType, GLOBAL) == kAudioDeviceTransportTypeAggregate) continue;
    NSString *uid = audioText(d[i], kAudioDevicePropertyDeviceUID), *name = audioText(d[i], kAudioObjectPropertyName);
    if (uid && name && !matches(name, @"^(ZoomAudioDevice|Microsoft Teams Audio)")) [out addObject:@{ @"id": uid, @"name": name, @"device": @(d[i]), @"current": JS(d[i] == defaultDevice(YES)) }];
  }
  return out;
}
static NSArray *cameras(void) { // "current" means some app is using it right now
  CMIOObjectPropertyAddress a = { kCMIOHardwarePropertyDevices, kCMIOObjectPropertyScopeGlobal, kCMIOObjectPropertyElementMain };
  CMIODeviceID d[32]; UInt32 used = 0; if (CMIOObjectGetPropertyData(kCMIOObjectSystemObject, &a, 0, NULL, sizeof d, &used, d)) return @[];
  NSMutableArray *out = [NSMutableArray array];
  for (UInt32 i = 0, count = used / sizeof *d; i < count; i++) {
    CFStringRef uid = NULL, name = NULL; UInt32 on = 0, got;
    CMIOObjectPropertyAddress u = { kCMIODevicePropertyDeviceUID, kCMIOObjectPropertyScopeGlobal, 0 }, n = { kCMIOObjectPropertyName, kCMIOObjectPropertyScopeGlobal, 0 }, r = { kCMIODevicePropertyDeviceIsRunningSomewhere, kCMIOObjectPropertyScopeWildcard, 0 };
    CMIOObjectGetPropertyData(d[i], &u, 0, NULL, sizeof uid, &got, &uid); CMIOObjectGetPropertyData(d[i], &n, 0, NULL, sizeof name, &got, &name); CMIOObjectGetPropertyData(d[i], &r, 0, NULL, sizeof on, &got, &on);
    NSString *id_ = CFBridgingRelease(uid), *name_ = CFBridgingRelease(name); if (id_ && name_) [out addObject:@{ @"id": id_, @"name": name_, @"current": JS(on) }];
  }
  return out;
}
static id zoomRow(NSString *heading, NSString *re) { // first matching label at or below a heading in Zoom's open device list
  __block BOOL below = NO; __block id hit = nil;
  walk(ZOOM, 2.0, ^BOOL(id e, NSString *role) {
    NSString *l = [role isEqual:@"AXUnknown"] ? axLabel(e) : nil; if (matches(l, heading)) below = YES;
    if (below && matches(l, re)) hit = e;
    return hit != nil;
  });
  return hit;
}
static BOOL zoomListClosed(NSString *heading) { // a search that ran out of time proves nothing
  __block BOOL open = NO;
  return walk(ZOOM, 2.0, ^BOOL(id e, NSString *role) { return open = [role isEqual:@"AXUnknown"] && matches(axLabel(e), heading); }) && !open;
}
static BOOL zoomPick(NSString *button, NSString *heading, NSString *re) { // rows ignore AXPress, so select the row and press Return
  if (!zoomRow(heading, heading) && !press(zoomButton(button, 1))) return NO;
  __block id label = nil; waitFor(1.5, ^BOOL { return (label = zoomRow(heading, re)) != nil; });
  id row = ax(ax(label, kAXParentAttribute), kAXParentAttribute); // label, cell, row
  if (!row || AXUIElementSetAttributeValue((__bridge AXUIElementRef)row, kAXSelectedAttribute, kCFBooleanTrue)) { zoomKey(53, 0); return NO; }
  usleep(200000); zoomKey(36, 0);
  if (waitFor(1.0, ^BOOL { return zoomListClosed(heading); })) return YES;
  zoomKey(53, 0); usleep(400000); return NO;
}
static BOOL useCamera(NSString *uid) { // macOS has no system-wide camera choice, so this changes it inside Zoom
  NSDictionary *(^cam)(void) = ^NSDictionary * { for (NSDictionary *c in cameras()) if ([c[@"id"] isEqual:uid]) return c; return nil; };
  BOOL (^on)(void) = ^BOOL { return [cam()[@"current"] boolValue]; }; NSString *name = cam()[@"name"];
  if (!name || ![zoomState(NO)[@"inCall"] boolValue]) return NO;
  NSString *re = [NSString stringWithFormat:@"^%@$", [NSRegularExpression escapedPatternForString:name]];
  // Always pick it, even if it is already on: another app may be the one using it.
  for (int attempt = 0; attempt < 2; attempt++) if (zoomPick(@"^video options$", @"^select a camera$", re) && waitFor(3.5, on)) return YES;
  return NO;
}
static BOOL useMicrophone(NSString *uid) { // changes the Mac's microphone, then makes sure Zoom follows it
  AudioDeviceID d = 0; for (NSDictionary *m in microphones()) if ([m[@"id"] isEqual:uid]) d = [m[@"device"] unsignedIntValue];
  if (!d) return NO;
  BOOL (^on)(void) = ^BOOL { return audioNumber(d, kAudioDevicePropertyDeviceIsRunningSomewhere, GLOBAL) != 0; }; BOOL wasOn = on();
  AudioObjectPropertyAddress a = addr(kAudioHardwarePropertyDefaultInputDevice, GLOBAL);
  if (AudioObjectSetPropertyData(kAudioObjectSystemObject, &a, 0, NULL, sizeof d, &d)) return NO;
  if (![zoomState(NO)[@"inCall"] boolValue]) return waitFor(1.0, ^BOOL { return defaultDevice(YES) == d; });
  if (!wasOn && waitFor(1.5, on)) return YES;
  return zoomPick(@"^audio options$", @"^select a microphone$", @"^same as system \\(") && waitFor(2.5, on);
}

#pragma mark - Light or dark

static BOOL macIsDark(void) { // also right when the Mac switches by itself at sunset
  CFPreferencesSynchronize(kCFPreferencesAnyApplication, kCFPreferencesCurrentUser, kCFPreferencesAnyHost);
  id v = CFBridgingRelease(CFPreferencesCopyValue(CFSTR("AppleInterfaceStyle"), kCFPreferencesAnyApplication, kCFPreferencesCurrentUser, kCFPreferencesAnyHost));
  return [v isKindOfClass:NSString.class] && [v caseInsensitiveCompare:@"Dark"] == NSOrderedSame;
}

#pragma mark - Command loop

static id handle(NSDictionary *q) {
  NSString *c = q[@"cmd"]; int v = [q[@"value"] intValue];
  if ([c isEqual:@"status"]) return @{ @"output": outputState(), @"litra": litraState(), @"dark": JS(macIsDark()),
    @"front": NSWorkspace.sharedWorkspace.frontmostApplication.bundleIdentifier ?: @"" };
  if ([c isEqual:@"camera"]) return camState();
  if ([c isEqual:@"volume"]) { Float32 level = MAX(0, MIN(100, v)) / 100.0f; return @(setOutput(VOLUME, &level)); }
  if ([c isEqual:@"mute"]) { UInt32 on = v != 0; return @(setOutput(kAudioDevicePropertyMute, &on)); }
  if ([c isEqual:@"litra.power"]) return @(litraSend(0x1c, v ? 1 : 0, 0) == kIOReturnSuccess);
  if ([c isEqual:@"litra.brightness"]) { v = MAX(20, MIN(250, v)); return @(litraSend(0x4c, v >> 8, v & 255) == kIOReturnSuccess); }
  if ([c isEqual:@"litra.temperature"]) { v = MAX(2700, MIN(6500, v)) / 100 * 100; return @(litraSend(0x9c, v >> 8, v & 255) == kIOReturnSuccess); }
  if ([c isEqual:@"camera.set"]) return @(camSet(q[@"name"], v));
  if ([c isEqual:@"calls"]) return @{ @"zoom": zoomState((v & 2) != 0), @"teams": teamsState((v & 1) != 0), @"trusted": JS(AXIsProcessTrusted()) };
  if ([c isEqual:@"call"]) return @(callAction(q[@"app"], q[@"what"]));
  if ([c isEqual:@"media"]) return @(mediaKey(v));
  if ([c isEqual:@"devices"]) {
    NSMutableArray *mics = [NSMutableArray array]; for (NSDictionary *m in microphones()) [mics addObject:@{ @"id": m[@"id"], @"name": m[@"name"], @"current": m[@"current"] }];
    return @{ @"mics": mics, @"cameras": cameras() };
  }
  if ([c isEqual:@"mic.use"]) return @(useMicrophone(q[@"device"]));
  if ([c isEqual:@"camera.use"]) return @(useCamera(q[@"device"]));
  return nil;
}
static void reply(NSDictionary *o) {
  NSData *d = [NSJSONSerialization dataWithJSONObject:o options:0 error:nil];
  fwrite(d.bytes, 1, d.length, stdout); fputc('\n', stdout); fflush(stdout);
}
int main(void) { @autoreleasepool {
  NSMutableData *buf = [NSMutableData data];
  dispatch_source_t src = dispatch_source_create(DISPATCH_SOURCE_TYPE_READ, 0, 0, dispatch_get_main_queue());
  dispatch_source_set_event_handler(src, ^{ @autoreleasepool {
    char b[8192]; ssize_t n = read(0, b, sizeof b); if (n <= 0) exit(0);
    [buf appendBytes:b length:n];
    for (;;) {
      const char *s = buf.bytes, *nl = memchr(s, '\n', buf.length); if (!nl) break;
      NSData *line = [buf subdataWithRange:NSMakeRange(0, nl - s)]; [buf replaceBytesInRange:NSMakeRange(0, nl - s + 1) withBytes:NULL length:0];
      NSDictionary *q = [NSJSONSerialization JSONObjectWithData:line options:0 error:nil];
      if (![q isKindOfClass:NSDictionary.class]) continue;
      id r = handle(q); reply(@{ @"id": q[@"id"] ?: @0, @"ok": @(r != nil), @"result": r ?: @"unknown command" });
    }
  } });
  dispatch_resume(src); CFRunLoopRun();
} return 0; }
