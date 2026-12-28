// NOT TESTED: this has never been built or run on Windows.
// The Windows app around server.mjs: a tray icon that keeps it running, and stops it cleanly on quit.
// It sits in the bin folder of the code it runs. Written in C# 5, so the compiler that comes with Windows can build it.
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

class App : ApplicationContext {
  const string Name = "DeskThing";
  static readonly string folder = Path.GetDirectoryName(Path.GetDirectoryName(Application.ExecutablePath));
  readonly SynchronizationContext ui = new WindowsFormsSynchronizationContext(); readonly StreamWriter log; readonly NotifyIcon icon; Process server; bool quitting;

  App(WaitHandle quit) {
    var logs = Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA"), Name); Directory.CreateDirectory(logs);
    log = new StreamWriter(new FileStream(Path.Combine(logs, "controller.log"), FileMode.Create, FileAccess.Write, FileShare.Read)) { AutoFlush = true }; // a new log each launch, so it cannot grow forever
    var dial = new Bitmap(32, 32); using (var g = Graphics.FromImage(dial)) { g.FillEllipse(Brushes.SteelBlue, 1, 1, 30, 30); g.FillRectangle(Brushes.White, 14, 4, 4, 12); }
    icon = new NotifyIcon { Icon = Icon.FromHandle(dial.GetHicon()), Text = Name, Visible = true, ContextMenu = new ContextMenu(new[] { new MenuItem("Quit " + Name, (s, e) => Quit()) }) };
    ThreadPool.RegisterWaitForSingleObject(quit, (s, timedOut) => ui.Post(x => Quit(), null), null, -1, true); SystemEvents.SessionEnding += (s, e) => Quit();
    Start();
  }
  void Say(string line) { if (line != null) lock (log) log.WriteLine(line); }
  void Start() {
    if (quitting) return;
    var p = server = new Process { EnableRaisingEvents = true, StartInfo = new ProcessStartInfo("node.exe", "--no-warnings server.mjs") { WorkingDirectory = folder, UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8 } };
    p.OutputDataReceived += (s, e) => Say(e.Data); p.ErrorDataReceived += (s, e) => Say(e.Data);
    p.Exited += (s, e) => ui.Post(x => { var again = new System.Windows.Forms.Timer { Interval = 2000 }; again.Tick += (t, y) => { again.Dispose(); Start(); }; again.Start(); }, null);
    try { p.Start(); } catch (Win32Exception e) { server = null; Say(e.Message); MessageBox.Show("Install Node 24 or later, then open this again.\n\n" + e.Message, Name); ui.Post(x => Quit(), null); return; }
    p.BeginOutputReadLine(); p.BeginErrorReadLine();
  }
  void Quit() { // closing its input asks the controller to hand the Car Thing back to its standby page and exit
    if (quitting) return; quitting = true; icon.Visible = false;
    if (server != null && !server.HasExited) { server.StandardInput.Close(); if (!server.WaitForExit(8000)) server.Kill(); }
    ExitThread();
  }

  [STAThread] static void Main(string[] args) {
    var id = Name + folder.ToLowerInvariant().Replace('\\', '/'); bool first; EventWaitHandle running;
    var quit = new EventWaitHandle(false, EventResetMode.AutoReset, id, out first);
    if (args.Contains("--quit")) { // asks the running copy to quit, and waits for it. The installer uses this.
      if (!first) quit.Set(); quit.Dispose();
      for (int i = 0; i < 100 && EventWaitHandle.TryOpenExisting(id, out running); i++) { running.Dispose(); Thread.Sleep(100); }
    } else if (first) { Application.Run(new App(quit)); quit.Dispose(); }
  }
}
