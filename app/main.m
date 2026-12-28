// The Mac app around server.mjs: keeps it running, and stops it cleanly on quit.
// app/build.sh writes the folder, Node, and PATH to use into Info.plist.
#import <Cocoa/Cocoa.h>
#import <EventKit/EventKit.h>
#import <ServiceManagement/ServiceManagement.h>

static NSString *info(NSString *key) { return [NSBundle.mainBundle objectForInfoDictionaryKey:key]; }

@interface App : NSObject <NSApplicationDelegate>
@end
@implementation App { NSTask *server; NSStatusItem *item; NSFileHandle *log; dispatch_source_t term; BOOL quitting; }

- (void)say:(NSString *)line { [log writeData:[[line stringByAppendingString:@"\n"] dataUsingEncoding:NSUTF8StringEncoding]]; }

- (void)start {
  if (quitting) return;
  NSMutableDictionary *env = [NSProcessInfo.processInfo.environment mutableCopy]; env[@"PATH"] = info(@"ControllerPath"); // apps do not get your shell's PATH
  NSTask *t = server = [NSTask new]; t.executableURL = [NSURL fileURLWithPath:info(@"ControllerNode")]; t.arguments = @[@"--no-warnings", @"server.mjs"];
  t.currentDirectoryURL = [NSURL fileURLWithPath:info(@"ControllerFolder")]; t.environment = env; t.standardOutput = t.standardError = log;
  t.terminationHandler = ^(NSTask *done) { dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{ [self start]; }); };
  NSError *e; if ([t launchAndReturnError:&e]) return;
  [self say:e.localizedDescription];
  NSAlert *a = [NSAlert new]; a.messageText = @"DeskThing could not start"; a.informativeText = [NSString stringWithFormat:@"Its folder or Node has moved. Run app/install.sh again.\n\n%@", e.localizedDescription];
  [NSApp activateIgnoringOtherApps:YES]; [a runModal]; [NSApp terminate:nil];
}

- (void)applicationDidFinishLaunching:(NSNotification *)n {
  NSString *path = [NSHomeDirectory() stringByAppendingFormat:@"/Library/Logs/%@.log", info(@"CFBundleName")];
  [NSFileManager.defaultManager createFileAtPath:path contents:nil attributes:nil]; log = [NSFileHandle fileHandleForWritingAtPath:path]; // a new log each launch, so it cannot grow forever
  NSImage *icon = [NSImage imageNamed:@"menu-icon"]; icon.template = YES; icon.accessibilityDescription = info(@"CFBundleName");
  item = [NSStatusBar.systemStatusBar statusItemWithLength:NSSquareStatusItemLength]; item.button.image = icon;
  item.menu = [NSMenu new]; [item.menu addItemWithTitle:[@"Quit " stringByAppendingString:info(@"CFBundleName")] action:@selector(terminate:) keyEquivalent:@"q"];
  signal(SIGTERM, SIG_IGN); term = dispatch_source_create(DISPATCH_SOURCE_TYPE_SIGNAL, SIGTERM, 0, dispatch_get_main_queue()); // so a plain kill also stops the server
  dispatch_source_set_event_handler(term, ^{ [NSApp terminate:nil]; }); dispatch_resume(term);
  if ([NSProcessInfo.processInfo.arguments containsObject:@"--start-at-login"]) { // only the installer passes this, so turning it off in System Settings sticks
    NSError *e; BOOL on = [SMAppService.mainAppService registerAndReturnError:&e]; [self say:on ? @"Starts at login" : [@"Could not set start at login: " stringByAppendingString:e.localizedDescription]];
    AXIsProcessTrustedWithOptions((__bridge CFDictionaryRef)@{ (__bridge id)kAXTrustedCheckOptionPrompt: @YES }); // the call buttons need this permission
    EKEventStore *store = [EKEventStore new]; // the meeting alerts need this one. The helper reads the calendar but cannot ask, because only an app gets a prompt
    [store requestFullAccessToEventsWithCompletion:^(BOOL ok, NSError *error) { (void)store; [self say:ok ? @"Can read calendars" : @"Cannot read calendars"]; }]; // naming the store in here keeps it until the answer, and no longer
  }
  [self start];
}

- (void)applicationWillTerminate:(NSNotification *)n { // the server hands the Car Thing back to its standby page before it exits
  quitting = YES; if (!server.isRunning) return;
  [server terminate]; for (int i = 0; i < 80 && server.isRunning; i++) usleep(100000);
  if (server.isRunning) kill(server.processIdentifier, SIGKILL);
}
@end

int main(void) { @autoreleasepool {
  NSApplication *app = NSApplication.sharedApplication; App *delegate = [App new]; app.delegate = delegate; [app run];
} }
