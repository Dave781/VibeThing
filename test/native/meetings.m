// Checks what `meetings` and the microphone part of `calls` report, on a made-up calendar, screen, and set of microphones. Nothing real is read.
#import <Cocoa/Cocoa.h>
#import <CoreAudio/CoreAudio.h>
#import <EventKit/EventKit.h>

static int bad; static void check(BOOL ok, const char *what) { if (!ok) { bad++; printf("not ok: %s\n", what); } }

// The screen: an element is a dictionary of its attributes, and a number stands for that error.
static NSDictionary *app, *session; static Boolean trusted = YES; static int reads, slow;
static AXUIElementRef readApp(pid_t pid) { return (AXUIElementRef)CFBridgingRetain(app); }
static AXError readScreen(AXUIElementRef e, CFStringRef name, CFTypeRef *v) {
  reads++; if (slow) usleep(slow); id x = ((__bridge NSDictionary *)(const void *)e)[(__bridge NSString *)name];
  if ([x isKindOfClass:NSNumber.class]) return [x intValue];
  if (!x) return kAXErrorNoValue;
  *v = CFBridgingRetain(x); return kAXErrorSuccess;
}
static AXError setTimeout(AXUIElementRef e, float seconds) { return kAXErrorSuccess; }
static Boolean readTrusted(void) { return trusted; }
static CFDictionaryRef readSession(void) { return session ? CFBridgingRetain(session) : NULL; }
#define AXUIElementCreateApplication readApp
#define AXUIElementCopyAttributeValue readScreen
#define AXUIElementSetMessagingTimeout setTimeout
#define AXIsProcessTrusted readTrusted
#define CGSessionCopyCurrentDictionary readSession

// The audio devices, numbered from 1: input streams, transport, whether something is using it, and a name.
static struct { UInt32 in, transport, on; const char *name; } audio[4]; static int names;
static OSStatus audioSize(AudioObjectID d, const AudioObjectPropertyAddress *a, UInt32 q, const void *p, UInt32 *size) { *size = audio[d - 1].in * 4; return 0; }
static OSStatus audioGet(AudioObjectID d, const AudioObjectPropertyAddress *a, UInt32 q, const void *p, UInt32 *size, void *out) {
  switch (a->mSelector) {
    case kAudioHardwarePropertyDevices: for (UInt32 i = 0; i < 4; i++) ((AudioDeviceID *)out)[i] = i + 1; *size = 16; break;
    case kAudioHardwarePropertyDefaultInputDevice: *(UInt32 *)out = 1; break;
    case kAudioDevicePropertyTransportType: *(UInt32 *)out = audio[d - 1].transport; break;
    case kAudioDevicePropertyDeviceIsRunningSomewhere: *(UInt32 *)out = audio[d - 1].on; break;
    case kAudioDevicePropertyDeviceUID: case kAudioObjectPropertyName: names++; *(CFTypeRef *)out = CFBridgingRetain(@(audio[d - 1].name)); break;
  }
  return 0;
}
#define AudioObjectGetPropertyData audioGet
#define AudioObjectGetPropertyDataSize audioSize

// Stands in for an event, a person, a calendar, or an account.
@interface Thing : NSObject
@property id title, startDate, endDate, organizer, attendees, URL, location, notes, calendarItemExternalIdentifier, source; @property BOOL isAllDay, isCurrentUser; @property NSInteger status, participantStatus, participantType;
@end
@implementation Thing @end
static id thing(NSDictionary *values) { Thing *t = [Thing new]; [t setValuesForKeysWithDictionary:values]; return t; }

// The calendar store, and how often it is asked for anything.
static NSArray *calendars, *events, *askedIn; static EKAuthorizationStatus given; static int accessAsks, stores, fetches, refreshes;
@interface Store : NSObject @end
@implementation Store
+ (EKAuthorizationStatus)authorizationStatusForEntityType:(EKEntityType)type { accessAsks++; return given; }
- (id)init { stores++; return [super init]; }
- (NSArray *)calendarsForEntityType:(EKEntityType)type { return calendars; }
- (id)predicateForEventsWithStartDate:(NSDate *)from endDate:(NSDate *)to calendars:(NSArray *)in { askedIn = in; return [NSPredicate predicateWithFormat:@"startDate >= %@ AND startDate <= %@", from, to]; }
- (NSArray *)eventsMatchingPredicate:(NSPredicate *)p { fetches++; return [events filteredArrayUsingPredicate:p]; }
- (void)refreshSourcesIfNecessary { refreshes++; }
@end
#define EKEventStore Store

#define main helper_main
#import "../../native/helper.m"
#undef main

#define T0 1700000000.0 // some time in the past, in seconds
#define ME @"me@example.com"
static id event(NSString *title, double minutes, NSDictionary *more) { // that many minutes after T0
  NSMutableDictionary *e = [@{ @"title": title, @"startDate": [NSDate dateWithTimeIntervalSince1970:T0 + minutes * 60], @"endDate": [NSDate dateWithTimeIntervalSince1970:T0 + minutes * 60 + 1800], @"calendarItemExternalIdentifier": title } mutableCopy];
  [e addEntriesFromDictionary:more ?: @{}]; return thing(e);
}
static id person(BOOL me, EKParticipantStatus status, EKParticipantType type) { return thing(@{ @"isCurrentUser": @(me), @"participantStatus": @(status), @"participantType": @(type) }); }

static void oneEvent(void) {
  id me = person(YES, EKParticipantStatusAccepted, EKParticipantTypePerson), notMe = person(YES, EKParticipantStatusDeclined, EKParticipantTypePerson), guest = person(NO, EKParticipantStatusDeclined, EKParticipantTypePerson);
  id room = person(NO, EKParticipantStatusAccepted, EKParticipantTypeRoom), screen = person(NO, EKParticipantStatusAccepted, EKParticipantTypeResource);
  check(!meeting(event(@"a", 5, @{ @"isAllDay": @YES })), "an all-day event is left out");
  check(!meeting(event(@"a", 5, @{ @"status": @(EKEventStatusCanceled) })), "a cancelled event is left out");
  check(!meeting(event(@"a", 5, @{ @"attendees": @[guest, notMe] })), "an event I declined is left out");
  check(meeting(event(@"a", 5, @{ @"attendees": @[me, guest], @"status": @(EKEventStatusTentative) })) != nil, "a tentative one that someone else declined stays");
  struct { NSDictionary *more; BOOL people; const char *what; } who[] = {
    { nil, NO, "a reminder to myself has no people" }, { @{ @"attendees": @[me], @"organizer": me }, NO, "just me is no people" }, { @{ @"attendees": @[me, room, screen] }, NO, "a room and a screen are no people" },
    { @{ @"attendees": @[me, guest] }, YES, "a guest is people" }, { @{ @"attendees": @[me], @"organizer": guest }, YES, "an invitation from someone is people" },
    { @{ @"URL": [NSURL URLWithString:@"https://example.zoom.us/j/123"] }, YES, "a Zoom link counts" }, { @{ @"location": @"https://teams.microsoft.com/l/meetup-join/abc" }, YES, "a Teams link counts" },
    { @{ @"notes": @"Agenda\nJoin: https://meet.google.com/abc-defg-hij" }, YES, "a Meet link in the notes counts" }, { @{ @"location": @"Room 4", @"notes": @"Bring the zoom lens", @"URL": [NSURL URLWithString:@"https://example.com"] }, NO, "other text and links do not count" } };
  for (int i = 0; i < 9; i++) check([meeting(event(@"a", 5, who[i].more))[@"people"] isEqual:@(who[i].people)], who[i].what);
  NSDictionary *m = meeting(event(@" Design\u2028review ", 5, nil)), *next = meeting(event(@" Design\u2028review ", 5 + 24 * 60, nil));
  check([m[@"start"] isEqual:@((long long)(T0 + 300) * 1000)] && [m[@"end"] isEqual:@((long long)(T0 + 2100) * 1000)], "start and end are in ms");
  check(![m[@"id"] isEqual:next[@"id"]] && [m[@"id"] isEqual:meeting(event(@" Design\u2028review ", 5, nil))[@"id"]], "each repeat of an event has a steady id of its own");
  check([m[@"title"] isEqual:@"Design review"], "a title is one trimmed line"); check([oneLine([NSString stringWithFormat:@"Lunch 😀 %C", (unichar)0xD83D]) isEqual:@"Lunch 😀"], "half an emoji is dropped, and a whole one stays"); check([oneLine(nil) isEqual:@""], "no title is an empty one");
}

static NSString *titles(NSString *name, double seconds) { NSArray *e = upcoming([Store new], name, T0 + seconds); return e ? [[e valueForKey:@"title"] componentsJoinedByString:@","] : @"not found"; }
static void calendar(void) {
  id google = thing(@{ @"title": @"Me@Example.com" }), work = thing(@{ @"title": @"ME@example.com", @"source": google }), team = thing(@{ @"title": @"Team", @"source": google }), home = thing(@{ @"title": @"Home", @"source": thing(@{ @"title": @"iCloud" }) }), bare = thing(@{});
  calendars = @[home, team, work, bare]; events = @[event(@"over", -16, nil), event(@"started", -15, nil), event(@"soon", 9, nil), event(@"hour", 60, nil), event(@"next", 60.5, nil), event(@"later", 61, nil), event(@"cancelled", 9, @{ @"status": @(EKEventStatusCanceled) })];
  check([titles(ME, 0) isEqual:@"started,soon,hour"], "events start from 15 minutes ago to 60 from now"); check([askedIn isEqual:@[work]], "a calendar's own name comes first, in any case");
  check([titles(ME, 59) isEqual:@"soon,hour,next"] && fetches == 1, "for a minute, answers come from memory, and are still right"); check([titles(ME, 60) isEqual:@"soon,hour,next,later"] && fetches == 2, "then the store is asked again");
  events = @[event(@"new", 20, nil)]; check([titles(ME, 61) isEqual:@"soon,hour,next,later"], "nothing says that anything changed");
  dispatch_sync(dispatch_get_global_queue(0, 0), ^{ [NSNotificationCenter.defaultCenter postNotificationName:EKEventStoreChangedNotification object:nil]; });
  check([titles(ME, 62) isEqual:@"new"] && fetches == 3, "a change is noticed at once"); titles(ME, 63); check(fetches == 3, "and fetched once");
  calendars = @[home, team, bare]; titles(ME, 130); check([askedIn isEqual:@[team]], "without a calendar of that name, the account of that name counts");
  calendars = @[home, bare]; check([titles(ME, 200) isEqual:@"not found"] && fetches == 4, "without either, it is not found, and nothing is fetched");
  check([titles(@"", 201) isEqual:@"new"] && !askedIn, "without a name, every calendar counts");

  check(!refreshes, "a refresh waits until the reply is out"); CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0, true); check(refreshes == 1, "the accounts are refreshed at the start");
  titles(@"", 299); CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0, true); check(refreshes == 1, "and not again within 5 minutes"); titles(@"", 300); CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0, true); check(refreshes == 2, "but after 5 minutes");
}

static NSDictionary *text(NSString *name, NSString *value) { return @{ @"AXIdentifier": name, @"AXValue": value }; }
static NSDictionary *alert(NSString *kind, NSString *key, NSString *label, NSArray *texts) { return @{ @"AXSubrole": [@"AXNotificationCenter" stringByAppendingString:kind], @"AXIdentifier": key, @"AXDescription": label, @"AXChildren": texts }; }
static void show(NSArray *alerts) { // where macOS 27 puts them, next to two widgets. Reading further into a widget would fail.
  NSDictionary *widget = @{ @"AXSubrole": @"AXUnknown", @"AXChildren": @(kAXErrorCannotComplete) };
  app = @{ @"AXWindows": alerts ? @[widget, @{ @"AXSubrole": @"AXSystemDialog", @"AXChildren": @[@{ @"AXSubrole": @"AXHostingView", @"AXChildren": @[@{ @"AXChildren": @[@{ @"AXChildren": alerts }] }, @{}] }] }, widget] : @[widget, widget] };
}
static NSArray *seen(BOOL *stacked) { BOOL any = NO; NSArray *r = meetingAlerts(&any); if (stacked) *stacked = any; return r; }
static void screen(void) {
  // Only alerts from Calendar, or with the site's name as a line of its own, may leave. A message that mentions the site stays private.
  NSDictionary *labels = @{ @"Calendar, Design review, 10:00 – 10:30 AM": @YES, @"Chat, Sam, are you free at 10:00?": @NO, @"Chat, Calendar, Lunch at 12:00": @NO, @"Calendar Tips, New trick, 10:00": @NO, @"Mail, Sam, my calendar, 10:00": @NO, @"": @NO };
  for (NSString *l in labels) if ((meetingAlert(@"AXNotificationCenterAlert", @"1", l, @{}) != nil) != [labels[l] boolValue]) { bad++; printf("not ok: alert \"%s\"\n", l.UTF8String); }
  NSDictionary *lines = @{ @"calendar.google.com": @YES, @"can you put Friday on calendar.google.com please": @NO, @"10:00 - 10:30am calendar.google.com": @NO, @"https://calendar.google.com/event?eid=abc": @NO, @"calendar.google.com/event?eid=abc": @NO, @"calendar.google.com.example.com": @NO, @"me@calendar.google.com": @NO };
  for (NSString *l in lines) if ((meetingAlert(@"AXNotificationCenterAlert", @"1", [@"Chat, Sam, " stringByAppendingString:l], @{ @"title": @"Sam", @"subtitle": l }) != nil) != [lines[l] boolValue]) { bad++; printf("not ok: line \"%s\"\n", l.UTF8String); }
  check(!meetingAlert(@"AXNotificationCenterAlert", nil, nil, @{ @"title": @"Calendar, Lunch" }), "an alert without a label stays private");

  BOOL stacked; session = @{};
  show(nil); reads = 0; check([seen(NULL) isEqual:@[]], "an empty screen has no alerts"); check(reads == 3, "a widget costs one read"); show(@[]); check([seen(NULL) isEqual:@[]], "nor does an empty list");
  show(@[alert(@"Alert", @"A1", @"Chat, Sam, secret plan", @[text(@"title", @"Sam"), text(@"body", @"secret plan")]),
         alert(@"Alert", @"B2", @"Calendar, Design review, Today at 10:00\u202fAM\nRoom 4", @[text(@"header", @"TIME SENSITIVE"), text(@"title", @"Design review"), @{ @"AXIdentifier": @"subtitle", @"AXValue": NSDate.date }, text(@"body", @"Today at 10:00\u202fAM\nRoom 4")]), // as Calendar shows it
         alert(@"Banner", @"C3", @"Google Chrome, 1:1, calendar.google.com, 11:00 – 11:30am", @[text(@"title", @"1:1"), text(@"subtitle", @"calendar.google.com"), text(@"body", @"11:00 – 11:30am"), @{ @"AXSubrole": @"AXImage" }])]);
  NSArray *want = @[@{ @"id": @"B2", @"title": @"Design review", @"text": @"Today at 10:00 AM Room 4", @"stays": @YES }, @{ @"id": @"C3", @"title": @"1:1", @"text": @"calendar.google.com 11:00 – 11:30am", @"stays": @NO }];
  check([seen(&stacked) isEqual:want], "meeting alerts come through, and the private one next to them does not"); check(!stacked, "single alerts are not piled up");
  NSDictionary *kinds = @{ @"Banner": @NO, @"BannerStack": @NO, @"Alert": @YES, @"AlertStack": @YES };
  for (NSString *k in kinds) { show(@[alert(k, @"D4", @"Calendar, Design review, stacked", @[text(@"title", @"Design review")])]); if (![seen(&stacked)[0][@"stays"] isEqual:kinds[k]] || stacked != [k hasSuffix:@"Stack"]) { bad++; printf("not ok: %s\n", k.UTF8String); } }
  show(@[alert(@"AlertStack", @"E5", @"Chat, Sam, secret plan, stacked", @[])]); check([seen(&stacked) isEqual:@[]] && stacked, "a private pile may hide a meeting, so it counts as piled up");
  show(@[alert(@"Alert", @"F6", @"Calendar, Design review", @[])]); check([seen(NULL)[0][@"title"] isEqual:@"Calendar, Design review"], "without a title line, the label is the title");

  // Not knowing is not the same as no alerts, which would clear one that is still up.
  app = @{ @"AXWindows": @(kAXErrorCannotComplete) }; check(!seen(NULL), "no answer from the app is not an empty screen"); app = @{ @"AXWindows": @(kAXErrorAttributeUnsupported) }; check([seen(NULL) isEqual:@[]], "but no windows is");
  NSDictionary *mute = @{ @"AXSubrole": @(kAXErrorCannotComplete) }; app = @{ @"AXWindows": @[mute, mute, mute] }; reads = 0; check(!seen(NULL) && reads == 2, "the first missing answer ends it");
  for (NSString *part in @[@"AXDescription", @"AXIdentifier", @"AXChildren"]) { NSMutableDictionary *a = [alert(@"Alert", @"G7", @"Calendar, Design review", @[]) mutableCopy]; a[part] = @(kAXErrorInvalidUIElement); show(@[a]); check(!seen(NULL), "nor is an alert that goes away while it is read"); }
  show(@[]); session = @{ @"CGSSessionScreenIsLocked": @YES }; reads = 0; check(!seen(NULL) && !reads, "a locked screen is unknown, and not read"); session = nil; check(!seen(NULL), "without a session it is unknown too"); session = @{};
  trusted = NO; check(!seen(NULL) && !reads, "without Accessibility it is unknown, and not read"); trusted = YES;
  NSMutableArray *many = [NSMutableArray array]; while (many.count < 400) [many addObject:@{}]; show(many); check([seen(NULL) isEqual:@[]], "a long list is read to the end");
  slow = 5000; CFAbsoluteTime t = CFAbsoluteTimeGetCurrent(); NSArray *r = seen(NULL); t = CFAbsoluteTimeGetCurrent() - t; slow = 0; check(!r && t < 1.5, "a slow app is given up on"); // the whole list would take 4 seconds
}

static void answer(void) { // all of it, as the service gets it
  show(@[alert(@"Alert", @"H8", @"Calendar, Lunch", @[text(@"title", @"Lunch")])]); NSArray *lunch = @[@{ @"id": @"H8", @"title": @"Lunch", @"text": @"", @"stays": @YES }];
  calendars = @[thing(@{ @"title": ME })]; events = @[event(@"soon", 20, nil)]; stores = accessAsks = 0; given = EKAuthorizationStatusNotDetermined;
  check([meetings(ME, T0 + 600) isEqual:@{ @"access": @"ask", @"found": @YES, @"events": @[], @"alerts": lunch, @"stacked": @NO }] && !stores, "without access there are alerts and no events, and no store is opened");
  given = EKAuthorizationStatusFullAccess; meetings(ME, T0 + 659); check(accessAsks == 1, "access is asked about once a minute, since that costs the most");
  NSDictionary *r = meetings(ME, T0 + 660); check([r[@"access"] isEqual:@"ok"] && [[r[@"events"] valueForKey:@"title"] isEqual:@[@"soon"]] && [r[@"alerts"] isEqual:lunch], "with access there are events too");
  check([meetings(@"other", T0 + 661)[@"found"] isEqual:@NO], "a calendar that is not there is not found"); check(stores == 1, "one store is kept");
  double t = T0 + 720; for (NSNumber *no in @[@(EKAuthorizationStatusDenied), @(EKAuthorizationStatusRestricted), @(EKAuthorizationStatusWriteOnly)]) { given = no.integerValue; r = meetings(ME, t); t += 60; check([r[@"access"] isEqual:@"denied"] && [r[@"events"] isEqual:@[]], "less than full access is denied"); }
  given = EKAuthorizationStatusFullAccess; meetings(ME, t); check(stores == 2, "access given again gets a new store");
  show(@[alert(@"AlertStack", @"I9", @"Calendar, Lunch, stacked", @[])]); check([meetings(ME, t)[@"stacked"] isEqual:@YES], "and it says when alerts are piled up");
  session = nil; r = handle(@{ @"cmd": @"meetings", @"calendar": NSNull.null }); check(r[@"alerts"] == NSNull.null && [NSJSONSerialization isValidJSONObject:r] && !askedIn, "the command takes no calendar, and says null when the screen is unknown");
}

static void microphone(void) {
  typeof(audio[0]) list[] = { { 1, kAudioDeviceTransportTypeBuiltIn, 0, "Laptop mic" }, { 1, kAudioDeviceTransportTypeUSB, 0, "Desk mic" }, { 0, kAudioDeviceTransportTypeBuiltIn, 1, "Speakers" }, { 1, kAudioDeviceTransportTypeVirtual, 0, "ZoomAudioDevice" } };
  memcpy(audio, list, sizeof audio); check(!microphones(YES).count && !names, "sound playing is not a microphone in use, and idle ones are not even named");
  audio[3].on = 1; check(!microphones(YES).count, "nor is Zoom's loopback"); audio[3].name = "Microsoft Teams Audio"; check(!microphones(YES).count, "nor the one from Teams");
  audio[1].on = 1; check(microphones(YES).count == 1, "a microphone that is not the default counts"); audio[1].on = 0; audio[0].on = 1; check(microphones(YES).count == 1, "and so does the default one");
  check([handle(@{ @"cmd": @"calls" })[@"mic"] isEqual:@YES], "calls says that a microphone is in use"); audio[0].on = 0; check([handle(@{ @"cmd": @"calls" })[@"mic"] isEqual:@NO], "and that none is");
  check([[microphones(NO) valueForKey:@"name"] isEqual:@[@"Laptop mic", @"Desk mic"]], "the list to choose from has every microphone, in use or not");
}

int main(void) { @autoreleasepool {
  oneEvent(); calendar(); screen(); answer(); microphone();
  puts(bad ? "meetings: FAILED" : "meetings: all correct"); return bad != 0;
} }
