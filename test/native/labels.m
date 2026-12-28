// Checks which call-window labels the helper would press. "End for all" and "Mute all" must never match.
#define main helper_main
#import "../../native/helper.m"
#undef main
int main(void) { @autoreleasepool {
  int bad = 0; NSDictionary *want = @{
    @"mic": @[@"Mute", @"Mute mic", @"Unmute mic (⌘⇧M)", @"Unmute"], @"cam": @[@"Turn camera off", @"Turn camera on (⌘⇧O)", @"Stop video", @"Start video"],
    @"hand": @[@"Raise your hand", @"Lower hand"], @"leave": @[@"Leave", @"Leave (⌘⇧H)", @"Leave meeting"],
    @"": @[@"Mute all", @"Ask all to unmute", @"Mute conversation", @"Mute participant", @"End", @"End meeting for all", @"Leave team", @"Leave chat", @"Leave computer audio", @"Video options"] };
  for (NSString *k in want) for (NSString *l in want[k]) if (![(classify(l) ?: @"") isEqual:k]) { bad++; printf("not ok: \"%s\" read as \"%s\"\n", l.UTF8String, (classify(l) ?: @"nothing").UTF8String); }
  NSDictionary *hand = @{ @"✋ Raise hand, Option+Y": @YES, @"Lower hand": @YES, @"Raise hand": @YES, @"Lower all hands": @NO, @"React": @NO, @"Someone raised a hand": @NO };
  for (NSString *l in hand) if (matches(l, ZOOMHAND) != [hand[l] boolValue]) { bad++; printf("not ok: hand label \"%s\"\n", l.UTF8String); }
  puts(bad ? "labels: FAILED" : "labels: all correct"); return bad != 0;
} }
