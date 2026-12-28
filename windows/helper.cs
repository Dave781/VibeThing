// NOT TESTED: this has never been built or run on Windows.
// The Windows helper: the same job, and the same JSON lines in and out, as native/helper.m on the Mac.
// Written in C# 5, so the compiler that comes with Windows can build it.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;
using Map = System.Collections.Generic.Dictionary<string, object>;

// ---------- volume and microphones (Core Audio). Methods named _1, _2 only hold their place.
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
[ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")] class PolicyConfig { }
[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDeviceEnumerator {
  [PreserveSig] int EnumAudioEndpoints(int flow, int state, out IMMDeviceCollection list);
  [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
}
[ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDeviceCollection {
  [PreserveSig] int GetCount(out int count);
  [PreserveSig] int Item(int index, out IMMDevice device);
}
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDevice {
  [PreserveSig] int Activate(ref Guid iid, int context, IntPtr options, [MarshalAs(UnmanagedType.IUnknown)] out object result);
  [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
  [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
}
[StructLayout(LayoutKind.Sequential, Pack = 4)] struct PropertyKey { public Guid Set; public int Id; }
[StructLayout(LayoutKind.Explicit, Size = 24)] struct PropVariant { [FieldOffset(0)] public short Type; [FieldOffset(8)] public IntPtr Text; }
[ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IPropertyStore {
  void _1(); void _2();
  [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
}
[ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioEndpointVolume {
  void _1(); void _2(); void _3(); void _4();
  [PreserveSig] int SetMasterVolumeLevelScalar(float level, ref Guid context);
  void _5();
  [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
  void _6(); void _7(); void _8(); void _9();
  [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid context);
  [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
}
[ComImport, Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IPolicyConfig { // undocumented, and what Windows' own sound settings use
  void _1(); void _2(); void _3(); void _4(); void _5(); void _6(); void _7(); void _8(); void _9(); void _10();
  [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
}

static class Audio {
  const int Output = 0, Input = 1, Media = 1, Calls = 2;
  static Guid none = Guid.Empty;
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVariant value);
  static IMMDeviceEnumerator Devices() { return (IMMDeviceEnumerator)new MMDeviceEnumerator(); }
  static IAudioEndpointVolume Speakers() {
    IMMDevice d; if (Devices().GetDefaultAudioEndpoint(Output, Media, out d) != 0) return null;
    var iid = typeof(IAudioEndpointVolume).GUID; object v; return d.Activate(ref iid, 23, IntPtr.Zero, out v) == 0 ? (IAudioEndpointVolume)v : null;
  }
  public static Map State() {
    var r = new Map(); var s = Speakers(); float level; bool muted; if (s == null) return r;
    if (s.GetMasterVolumeLevelScalar(out level) == 0) r["volume"] = (int)Math.Round(level * 100);
    if (s.GetMute(out muted) == 0) r["muted"] = muted;
    return r;
  }
  public static bool SetVolume(int percent) { var s = Speakers(); return s != null && s.SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, percent)) / 100f, ref none) == 0; }
  public static bool SetMute(bool on) { var s = Speakers(); return s != null && s.SetMute(on, ref none) >= 0; } // 1 means it already was
  static string Name(IMMDevice d) {
    IPropertyStore store; PropVariant v; var key = new PropertyKey { Set = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), Id = 14 };
    if (d.OpenPropertyStore(0, out store) != 0 || store.GetValue(ref key, out v) != 0) return null;
    var name = v.Type == 31 ? Marshal.PtrToStringUni(v.Text) : null; PropVariantClear(ref v); return name;
  }
  public static List<Map> Microphones() {
    var r = new List<Map>(); var devices = Devices(); IMMDeviceCollection list; IMMDevice d; int count; string current = null, id;
    if (devices.GetDefaultAudioEndpoint(Input, Calls, out d) == 0) d.GetId(out current);
    if (devices.EnumAudioEndpoints(Input, 1, out list) != 0 || list.GetCount(out count) != 0) return r;
    for (int i = 0; i < count; i++) if (list.Item(i, out d) == 0 && d.GetId(out id) == 0) r.Add(new Map { { "id", id }, { "name", Name(d) ?? "Microphone" }, { "current", id == current } });
    return r;
  }
  public static bool UseMicrophone(string id) { // for everything on the computer. Zoom and Teams follow it when set to the system microphone.
    if (!Microphones().Any(m => (string)m["id"] == id)) return false;
    var policy = (IPolicyConfig)new PolicyConfig(); return new[] { 0, 1, 2 }.All(role => policy.SetDefaultEndpoint(id, role) == 0);
  }
}

// ---------- Litra Glow (HID, protocol per litra-rs 3.3.0)
static class Litra {
  [StructLayout(LayoutKind.Sequential)] struct InterfaceData { public int Size; public Guid Class; public int Flags; public IntPtr Reserved; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct InterfaceDetail { public int Size; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 512)] public string Path; }
  [StructLayout(LayoutKind.Sequential)] struct Caps { public ushort Usage, UsagePage, InputLength, OutputLength, FeatureLength; [MarshalAs(UnmanagedType.ByValArray, SizeConst = 27)] public ushort[] Rest; }
  [DllImport("hid.dll")] static extern void HidD_GetHidGuid(out Guid guid);
  [DllImport("hid.dll")] static extern bool HidD_GetPreparsedData(SafeFileHandle device, out IntPtr data);
  [DllImport("hid.dll")] static extern bool HidD_FreePreparsedData(IntPtr data);
  [DllImport("hid.dll")] static extern int HidP_GetCaps(IntPtr data, out Caps caps);
  [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern IntPtr SetupDiGetClassDevs(ref Guid guid, string enumerator, IntPtr window, int flags);
  [DllImport("setupapi.dll")] static extern bool SetupDiEnumDeviceInterfaces(IntPtr set, IntPtr device, ref Guid guid, int index, ref InterfaceData data);
  [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr set, ref InterfaceData data, ref InterfaceDetail detail, int size, out int needed, IntPtr device);
  [DllImport("setupapi.dll")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr set);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern SafeFileHandle CreateFile(string path, uint access, int share, IntPtr security, int mode, int flags, IntPtr template);

  static FileStream light; static Task<int> reading; static readonly byte[] incoming = new byte[20];
  static FileStream Open() {
    Guid hid; HidD_GetHidGuid(out hid); var set = SetupDiGetClassDevs(ref hid, null, IntPtr.Zero, 0x12); // present, with an interface
    try {
      var data = new InterfaceData(); data.Size = Marshal.SizeOf(data);
      for (int i = 0; SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref hid, i, ref data); i++) {
        var detail = new InterfaceDetail { Size = IntPtr.Size == 8 ? 8 : 6 }; int needed;
        if (!SetupDiGetDeviceInterfaceDetail(set, ref data, ref detail, Marshal.SizeOf(detail), out needed, IntPtr.Zero) || detail.Path.IndexOf("vid_046d&pid_c900", StringComparison.OrdinalIgnoreCase) < 0) continue;
        var handle = CreateFile(detail.Path, 0xC0000000, 3, IntPtr.Zero, 3, 0x40000000, IntPtr.Zero); if (handle.IsInvalid) continue;
        IntPtr parsed; var caps = new Caps(); if (HidD_GetPreparsedData(handle, out parsed)) { HidP_GetCaps(parsed, out caps); HidD_FreePreparsedData(parsed); }
        if (caps.OutputLength == 20) return new FileStream(handle, FileAccess.ReadWrite, 1, true); // the light has more than one interface, and this is the one that takes commands
        handle.Close();
      }
    } finally { SetupDiDestroyDeviceInfoList(set); }
    return null;
  }
  static T Using<T>(Func<T> job, T failed) { // a light that was unplugged is opened again next time
    try { if (light == null) { light = Open(); reading = null; } return light == null ? failed : job(); }
    catch (Exception e) { if (!(e is IOException || e is AggregateException || e is ObjectDisposedException)) throw; light.Dispose(); light = null; return failed; }
  }
  static void Write(byte command, int value, bool wide) { var m = new byte[20]; m[0] = 0x11; m[1] = 0xff; m[2] = 0x04; m[3] = command; m[4] = (byte)(wide ? value >> 8 : value); m[5] = (byte)(wide ? value : 0); light.Write(m, 0, 20); light.Flush(); }
  static int Ask(byte command, bool wide) {
    Write(command, 0, false);
    for (var clock = Stopwatch.StartNew(); clock.ElapsedMilliseconds < 400;) {
      if (reading == null) reading = light.ReadAsync(incoming, 0, 20);
      if (!reading.Wait(Math.Max(1, 400 - (int)clock.ElapsedMilliseconds))) break; // the same read carries on next time
      reading = null; if (incoming[2] == 0x04 && incoming[3] == command) return wide ? incoming[4] * 256 + incoming[5] : incoming[4];
    }
    return -1;
  }
  public static Map State() {
    return Using(() => { int on = Ask(0x01, false); return on < 0 ? new Map { { "connected", true } } : new Map { { "connected", true }, { "on", on == 1 }, { "brightness", Ask(0x31, true) }, { "temperature", Ask(0x81, true) } }; }, new Map { { "connected", false } });
  }
  public static bool Set(byte command, int value, bool wide) { return Using(() => { Write(command, value, wide); return true; }, false); }
}

// ---------- C920 webcam (DirectShow)
[ComImport, Guid("62BE5D10-60EB-11D0-BD3B-00A0C911CE86")] class SystemDeviceEnum { }
[ComImport, Guid("29840822-5B84-11D0-BD3B-00A0C911CE86"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ICreateDevEnum { [PreserveSig] int CreateClassEnumerator(ref Guid category, out IEnumMoniker list, int flags); }
[ComImport, Guid("55272A00-42CB-11CE-8135-00AA004BB851"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IPropertyBag { [PreserveSig] int Read([MarshalAs(UnmanagedType.LPWStr)] string name, ref object value, IntPtr log); }
[ComImport, Guid("C6E13370-30AC-11D0-A18C-00A0C9118956"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAMCameraControl {
  [PreserveSig] int GetRange(int property, out int min, out int max, out int step, out int normal, out int flags);
  [PreserveSig] int Set(int property, int value, int flags);
  [PreserveSig] int Get(int property, out int value, out int flags);
}
[ComImport, Guid("C6E13360-30AC-11D0-A18C-00A0C9118956"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAMVideoProcAmp {
  [PreserveSig] int GetRange(int property, out int min, out int max, out int step, out int normal, out int flags);
  [PreserveSig] int Set(int property, int value, int flags);
  [PreserveSig] int Get(int property, out int value, out int flags);
}
static class Webcam {
  const int Auto = 1, Manual = 2;
  class Control { public bool Lens, Switch; public int Id; } // Lens: on the camera itself, not the picture. Switch: turns the automatic setting on or off
  static readonly Dictionary<string, Control> controls = new Dictionary<string, Control> {
    { "zoom", new Control { Lens = true, Id = 3 } }, { "autofocus", new Control { Lens = true, Id = 6, Switch = true } },
    { "brightness", new Control { Id = 0 } }, { "contrast", new Control { Id = 1 } }, { "autowhite", new Control { Id = 7, Switch = true } } };
  static object Open() {
    IEnumMoniker list; var category = new Guid("860BB310-5D01-11D0-BD3B-00A0C911CE86"); if (((ICreateDevEnum)new SystemDeviceEnum()).CreateClassEnumerator(ref category, out list, 0) != 0) return null;
    for (var m = new IMoniker[1]; list.Next(1, m, IntPtr.Zero) == 0;) {
      object bag, path = null, camera; var bagId = typeof(IPropertyBag).GUID; m[0].BindToStorage(null, null, ref bagId, out bag);
      if (((IPropertyBag)bag).Read("DevicePath", ref path, IntPtr.Zero) != 0 || !Regex.IsMatch((string)path, "vid_046d&pid_(082d|0892|08e5)", RegexOptions.IgnoreCase)) continue; // the C920 models
      var filter = new Guid("56A86895-0AD4-11CE-B03A-0020AF0BA770"); m[0].BindToObject(null, null, ref filter, out camera); return camera;
    }
    return null;
  }
  static Map Read(object camera, Control c) {
    int value, flags, min, max, step, normal, can, error; var lens = camera as IAMCameraControl; var picture = camera as IAMVideoProcAmp;
    if (c.Lens ? lens == null : picture == null) return new Map { { "error", "not supported" } };
    error = c.Lens ? lens.Get(c.Id, out value, out flags) : picture.Get(c.Id, out value, out flags); if (error != 0) return new Map { { "error", "0x" + error.ToString("x") } };
    if (c.Switch) return new Map { { "value", (flags & Auto) != 0 ? 1 : 0 } };
    error = c.Lens ? lens.GetRange(c.Id, out min, out max, out step, out normal, out can) : picture.GetRange(c.Id, out min, out max, out step, out normal, out can);
    return error != 0 ? new Map { { "error", "0x" + error.ToString("x") } } : new Map { { "value", value }, { "min", min }, { "max", max } };
  }
  public static Map State() { var camera = Open(); var r = new Map { { "connected", camera != null } }; if (camera != null) foreach (var c in controls) r[c.Key] = Read(camera, c.Value); return r; }
  public static bool Set(string name, int value) {
    Control c; object camera; int now, flags; if (!controls.TryGetValue(name, out c) || (camera = Open()) == null) return false;
    var lens = camera as IAMCameraControl; var picture = camera as IAMVideoProcAmp; if (c.Lens ? lens == null : picture == null) return false;
    if (c.Switch) { if ((c.Lens ? lens.Get(c.Id, out now, out flags) : picture.Get(c.Id, out now, out flags)) != 0) return false; flags = value != 0 ? Auto : Manual; value = now; } else flags = Manual;
    return (c.Lens ? lens.Set(c.Id, value, flags) : picture.Set(c.Id, value, flags)) == 0;
  }
}

// ---------- Zoom and Teams (UI Automation)
class CallApp {
  readonly string process; readonly bool zoom; readonly Dictionary<string, AutomationElement> found = new Dictionary<string, AutomationElement>(); DateTime nextSearch;
  public CallApp(string process, bool zoom) { this.process = process; this.zoom = zoom; }

  static readonly Dictionary<string, string> teamsIds = new Dictionary<string, string> { { "microphone-button", "mic" }, { "video-button", "cam" }, { "raisehands-button", "hand" }, { "hangup-button", "leave" } };
  static readonly Condition buttons = new OrCondition(new[] { ControlType.Button, ControlType.CheckBox, ControlType.SplitButton, ControlType.MenuItem }.Select(t => (Condition)new PropertyCondition(AutomationElement.ControlTypeProperty, t)).ToArray());
  static bool Is(string label, string pattern) { return label != null && Regex.IsMatch(label, pattern, RegexOptions.IgnoreCase); }
  // Whole labels only, with an optional shortcut or state after them, so "Mute all" or "End meeting for all" can never be pressed.
  public static string Classify(string label) {
    const string rest = @"(,.*| \(.*\))?$";
    if (Is(label, @"^(un)?mute( (my )?(mic|microphone|audio))?" + rest)) return "mic";
    if (Is(label, @"^((start|stop) (my )?video|turn (your |my )?(camera|video) (on|off))" + rest)) return "cam";
    if (Is(label, @"^(raise|lower) (your |my )?hand" + rest)) return "hand";
    return Is(label, @"^leave( meeting| call)?" + rest) ? "leave" : null;
  }
  IEnumerable<AutomationElement> Buttons() {
    foreach (var p in Process.GetProcessesByName(process)) using (p)
      foreach (AutomationElement window in AutomationElement.RootElement.FindAll(TreeScope.Children, new PropertyCondition(AutomationElement.ProcessIdProperty, p.Id)))
        foreach (AutomationElement b in window.FindAll(TreeScope.Descendants, buttons)) yield return b;
  }
  void Search() {
    found.Clear(); var cache = new CacheRequest(); cache.Add(AutomationElement.NameProperty); cache.Add(AutomationElement.AutomationIdProperty);
    using (cache.Activate()) foreach (var b in Buttons()) {
      string k; if (zoom || !teamsIds.TryGetValue(b.Cached.AutomationId, out k)) k = Classify(b.Cached.Name);
      if (k != null && !found.ContainsKey(k)) found[k] = b;
    }
  }
  string Label(string k) { AutomationElement e; try { return found.TryGetValue(k, out e) ? e.Current.Name : null; } catch (ElementNotAvailableException) { found.Remove(k); return null; } }
  static bool Press(AutomationElement e) {
    object p; if (e.TryGetCurrentPattern(InvokePattern.Pattern, out p)) ((InvokePattern)p).Invoke(); else if (e.TryGetCurrentPattern(TogglePattern.Pattern, out p)) ((TogglePattern)p).Toggle(); else return false;
    return true;
  }
  public Map State(bool search) {
    var running = Process.GetProcessesByName(process); foreach (var p in running) p.Dispose();
    if (running.Length == 0) { found.Clear(); return new Map { { "running", false } }; }
    if (Label("mic") == null && search && DateTime.UtcNow >= nextSearch) { Search(); nextSearch = DateTime.UtcNow.AddSeconds(2); }
    string mic = Label("mic"), cam = Label("cam"), hand = Label("hand");
    var r = new Map { { "running", true }, { "inCall", mic != null && (zoom || Label("leave") != null) } }; // Zoom shows a host "End" instead of "Leave"
    if (mic != null) r["muted"] = Is(mic, "^unmute"); if (cam != null) r["camera"] = Is(cam, "^stop|^turn .*off"); if (hand != null) r["hand"] = Is(hand, "^lower");
    return r;
  }
  public bool Do(string what) {
    if (Label(what) == null) Search(); AutomationElement e; if (!found.TryGetValue(what, out e) || !Press(e)) return false;
    if (what != "leave" || !zoom) return true;
    Thread.Sleep(700); var confirm = Buttons().FirstOrDefault(b => Is(b.Current.Name, @"^leave meeting(,.*| \(.*\))?$")); return confirm != null && Press(confirm); // Zoom asks first. Never "End for all".
  }
}

static class Helper {
  static readonly CallApp zoom = new CallApp("Zoom", true), teams = new CallApp("ms-teams", false);
  [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, int flags, UIntPtr extra);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window, out int process);
  static bool MediaKey(int key) { byte k = (byte)(key == 16 ? 0xB3 : key == 17 ? 0xB0 : 0xB1); keybd_event(k, 0, 1, UIntPtr.Zero); keybd_event(k, 0, 3, UIntPtr.Zero); return true; } // the Mac's numbers: play, next, previous
  static string Front() { int id; GetWindowThreadProcessId(GetForegroundWindow(), out id); try { using (var p = Process.GetProcessById(id)) return p.ProcessName.ToLowerInvariant(); } catch (ArgumentException) { return ""; } }
  static bool Dark() { return (Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1) as int?) == 0; }
  static int Between(int low, int high, int v) { return Math.Max(low, Math.Min(high, v)); }

  static object Handle(Map q) {
    object x; Func<string, string> text = k => q.TryGetValue(k, out x) ? x as string : null; int v = q.TryGetValue("value", out x) && x != null ? Convert.ToInt32(x) : 0;
    switch (text("cmd")) {
      case "status": return new Map { { "output", Audio.State() }, { "litra", Litra.State() }, { "dark", Dark() }, { "front", Front() } };
      case "volume": return Audio.SetVolume(v);
      case "mute": return Audio.SetMute(v != 0);
      case "devices": return new Map { { "mics", Audio.Microphones() }, { "cameras", new object[0] } }; // the camera is chosen in Zoom itself on Windows
      case "mic.use": return Audio.UseMicrophone(text("device"));
      case "camera": return Webcam.State();
      case "camera.set": return Webcam.Set(text("name"), v);
      case "litra.power": return Litra.Set(0x1c, v != 0 ? 1 : 0, false);
      case "litra.brightness": return Litra.Set(0x4c, Between(20, 250, v), true);
      case "litra.temperature": return Litra.Set(0x9c, Between(2700, 6500, v) / 100 * 100, true);
      case "calls": return new Map { { "zoom", zoom.State(true) }, { "teams", teams.State((v & 1) != 0) }, { "trusted", true } }; // Windows needs no permission for this
      case "call": return (text("app") == "zoom" ? zoom : teams).Do(text("what"));
      case "media": return MediaKey(v);
      default: return null;
    }
  }
  [MTAThread] static void Main() {
    var json = new JavaScriptSerializer(); var utf8 = new UTF8Encoding(false); string line;
    var input = new StreamReader(Console.OpenStandardInput(), utf8); var output = new StreamWriter(Console.OpenStandardOutput(), utf8) { AutoFlush = true, NewLine = "\n" };
    while ((line = input.ReadLine()) != null) { // ends when the controller does
      object id = 0, result = null;
      try { var q = json.Deserialize<Map>(line); q.TryGetValue("id", out id); result = Handle(q); } catch (Exception e) { Console.Error.WriteLine(e.GetType().Name + ": " + e.Message); } // one bad answer from an app must not end the helper
      output.WriteLine(json.Serialize(new Map { { "id", id }, { "ok", result != null }, { "result", result } }));
    }
  }
}
