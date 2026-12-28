// Prints what macOS says is playing, one JSON line whenever it changes. Run with: osascript -l JavaScript
ObjC.import('Foundation'); ObjC.import('unistd');
function run() {
  $.NSBundle.bundleWithPath('/System/Library/PrivateFrameworks/MediaRemote.framework/').load;
  const R = $.NSClassFromString('MRNowPlayingRequest'), out = $.NSFileHandle.fileHandleWithStandardOutput;
  const get = f => { try { const v = f(); return v === undefined ? null : v; } catch (e) { return null; } };
  let last = '', lastArt = '';
  while ($.getppid() !== 1) { // stops if the controller is gone, however it ended
    const info = get(() => R.localNowPlayingItem.nowPlayingInfo);
    const field = k => info && get(() => ObjC.unwrap(info.valueForKey('kMRMediaRemoteNowPlayingInfo' + k)));
    const s = { playing: !!get(() => R.localIsPlaying), app: get(() => ObjC.unwrap(R.localNowPlayingPlayerPath.client.displayName)),
      title: field('Title'), artist: field('Artist'), album: field('Album') };
    const key = [s.title, s.artist, s.album].join('|');
    let line = JSON.stringify(s);
    if (line !== last) {
      last = line;
      if (key !== lastArt) { const a = info && get(() => ObjC.unwrap(info.valueForKey('kMRMediaRemoteNowPlayingInfoArtworkData').base64EncodedStringWithOptions(0))); s.art = a || ''; if (a || !s.title) lastArt = key; else last = ''; line = JSON.stringify(s); }
      out.writeData($(line + '\n').dataUsingEncoding(4));
    }
    delay(1);
  }
}
