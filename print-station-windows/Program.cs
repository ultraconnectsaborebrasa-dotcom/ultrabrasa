using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Printing;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace UltrabrasaPrint {
    internal static class Program {
        [STAThread]
        private static void Main(string[] args) {
            using (var mutex = new Mutex(true, @"Local\UltrabrasaPrint_v1", out bool first)) {
                if (!first) {
                    MessageBox.Show("O Ultrabrasa Print já está aberto. Procure o ícone perto do relógio do Windows.", "Ultrabrasa Print");
                    return;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new StationForm(args.Contains("--minimized")));
                GC.KeepAlive(mutex);
            }
        }
    }

    internal sealed class StationForm : Form {
        // Deliberately fixed to the same published HTTPS origin as the existing desktop.
        private const string StationUrl = "https://ultrabrasa.lovable.app/print-station";
        private const string PrefKey = @"Software\UltrabrasaPrint";
        private const string StartupKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string StartupName = "UltrabrasaPrint";
        private const string BridgeScript = @"if(window.top===window && location.origin==='https://ultrabrasa.lovable.app' && location.pathname==='/print-station'){Object.defineProperty(window,'__ultrabrasaPrintV1',{value:true,writable:false,configurable:false});}";
        private readonly WebView2 station = new WebView2 { Dock = DockStyle.Fill };
        private readonly WebView2 receipt = new WebView2 { Dock = DockStyle.Fill };
        private readonly ComboBox printer = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Width = 255 };
        private readonly CheckBox startup = new CheckBox { Text = "Iniciar com Windows", AutoSize = true };
        private readonly Label status = new Label { Text = "Inicializando…", AutoSize = false, Height = 42, Dock = DockStyle.Bottom, Padding = new Padding(12,6,12,6), BackColor = Color.FromArgb(29,33,40), ForeColor = Color.WhiteSmoke };
        private readonly NotifyIcon tray = new NotifyIcon { Icon = SystemIcons.Application, Text = "Ultrabrasa Print", Visible = true };
        private readonly System.Windows.Forms.Timer heartbeat = new System.Windows.Forms.Timer { Interval = 5000 };
        private readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 450000 };
        private readonly bool minimizedOnStart;
        private bool quitting, ready, printing, navigating, retryNavigation, loadingPrinters, startupLoading, loadingReceipt;
        private int ticks, failures;
        private DateTime nextNavigation = DateTime.MinValue;
        private string connection = "Conectando ao servidor…";
        private bool connected;
        private readonly Icon appIcon = CreatePrinterIcon();
        private string selectedName = "";

        internal StationForm(bool minimized) {
            minimizedOnStart = minimized;
            Text = "Ultrabrasa Print 2.0";
            Font = new Font("Segoe UI", 10F);
            BackColor = Color.FromArgb(19,22,28);
            StartPosition = FormStartPosition.CenterScreen;
            Size = new Size(680, 850);
            MinimumSize = new Size(480, 610);
            Icon = appIcon; tray.Icon = appIcon;
            var top = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 94, Padding = new Padding(12,8,12,5), WrapContents = true, BackColor = Color.FromArgb(29,33,40), ForeColor = Color.WhiteSmoke };
            var refresh = NativeButton("Atualizar");
            var reconnect = NativeButton("Reconectar");
            top.Controls.Add(new Label { Text = "Impressora Windows", AutoSize = true, Padding = new Padding(0,7,0,0), ForeColor = Color.WhiteSmoke });
            top.Controls.Add(printer); top.Controls.Add(refresh); top.Controls.Add(reconnect);
            startup.ForeColor = Color.WhiteSmoke; startup.Margin = new Padding(5,6,5,0); top.Controls.Add(startup);
            reconnect.Click += (_, __) => { if (!ready || printing || navigating) return; nextNavigation = DateTime.MinValue; retryNavigation = true; TryReconnect(); };
            // Receipt rendering shares the window but sits behind the station UI.
            // It never loads remote pages, never has a JS bridge and never executes script.
            Controls.Add(receipt); Controls.Add(station); station.BringToFront();
            Controls.Add(status); Controls.Add(top);
            selectedName = ReadPreference("Printer");
            RefreshPrinters();
            startupLoading = true;
            try { using (var key = Registry.CurrentUser.OpenSubKey(StartupKey)) startup.Checked = key?.GetValue(StartupName) != null; } catch { }
            startupLoading = false;
            printer.SelectedIndexChanged += (_, __) => {
                if (loadingPrinters) return;
                selectedName = printer.SelectedItem as string ?? "";
                SavePreference("Printer", selectedName);
                UpdateStatus();
            };
            refresh.Click += (_, __) => RefreshPrinters();
            startup.CheckedChanged += (_, __) => SetStartup();
            var menu = new ContextMenuStrip();
            menu.Items.Add("Abrir central", null, (_, __) => RestoreWindow());
            menu.Items.Add("Atualizar impressoras", null, (_, __) => RefreshPrinters());
            menu.Items.Add("Reconectar central", null, (_, __) => { if (ready && !printing && !navigating) { nextNavigation=DateTime.MinValue; retryNavigation=true; TryReconnect(); } });
            menu.Items.Add("Sair e parar impressão", null, (_, __) => {
                if (printing) { MessageBox.Show("Aguarde o envio atual terminar.", Text); return; }
                quitting = true; Close();
            });
            tray.ContextMenuStrip = menu;
            tray.DoubleClick += (_, __) => RestoreWindow();
            Resize += (_, __) => { if (WindowState == FormWindowState.Minimized && ready) Hide(); };
            FormClosing += (_, e) => {
                if (!quitting && e.CloseReason == CloseReason.UserClosing && ready) { e.Cancel = true; Hide(); }
            };
            FormClosed += (_, __) => { heartbeat.Stop(); tray.Visible = false; tray.Dispose(); appIcon.Dispose(); };
            heartbeat.Tick += (_, __) => OnHeartbeat();
            Shown += async (_, __) => await InitializeAsync();
        }

        private static Button NativeButton(string text) {
            var button = new Button { Text = text, AutoSize = true, FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(50,55,65), ForeColor = Color.WhiteSmoke, Padding = new Padding(4,2,4,2) };
            button.FlatAppearance.BorderColor = Color.FromArgb(90,96,108);
            return button;
        }
        [System.Runtime.InteropServices.DllImport("user32.dll")] private static extern bool DestroyIcon(IntPtr handle);
        private static Icon CreatePrinterIcon() {
            using (var bitmap = new Bitmap(64,64)) using (var g = Graphics.FromImage(bitmap)) {
                g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
                g.Clear(Color.Transparent);
                using (var background = new SolidBrush(Color.FromArgb(224,99,32))) g.FillEllipse(background,2,2,60,60);
                using (var paper = new SolidBrush(Color.White)) { g.FillRectangle(paper,20,11,24,16); g.FillRectangle(paper,14,25,36,21); g.FillRectangle(paper,20,40,24,13); }
                using (var detail = new SolidBrush(Color.FromArgb(224,99,32))) { g.FillRectangle(detail,23,43,18,2); g.FillRectangle(detail,23,48,14,2); g.FillEllipse(detail,42,29,4,4); }
                var handle = bitmap.GetHicon();
                try { using (var icon = System.Drawing.Icon.FromHandle(handle)) return (Icon)icon.Clone(); } finally { DestroyIcon(handle); }
            }
        }
        private static bool IsStationUrl(string value) {
            return Uri.TryCreate(value, UriKind.Absolute, out var uri)
                && uri.Scheme == Uri.UriSchemeHttps && uri.IsDefaultPort
                && String.Equals(uri.Host, "ultrabrasa.lovable.app", StringComparison.OrdinalIgnoreCase)
                && uri.UserInfo.Length == 0 && uri.AbsolutePath == "/print-station"
                && uri.Query.Length == 0 && uri.Fragment.Length == 0;
        }
        private string ReadPreference(string key) {
            try { using (var prefs = Registry.CurrentUser.OpenSubKey(PrefKey)) return prefs?.GetValue(key) as string ?? ""; } catch { return ""; }
        }
        private void SavePreference(string key, string value) {
            try { using (var prefs = Registry.CurrentUser.CreateSubKey(PrefKey)) prefs?.SetValue(key, value); } catch { status.Text = "Não foi possível salvar a configuração."; }
        }
        private void SetStartup() {
            if (startupLoading) return;
            try {
                using (var key = Registry.CurrentUser.CreateSubKey(StartupKey)) {
                    if (key == null) throw new InvalidOperationException();
                    if (startup.Checked) key.SetValue(StartupName, "\"" + Application.ExecutablePath + "\" --minimized");
                    else key.DeleteValue(StartupName, false);
                }
            } catch {
                startupLoading = true; startup.Checked = false; startupLoading = false;
                MessageBox.Show("Não foi possível alterar a inicialização automática do Windows.", Text);
            }
        }
        private void RestoreWindow() { Show(); WindowState = FormWindowState.Normal; Activate(); }
        private string[] InstalledPrinters() {
            try { return PrinterSettings.InstalledPrinters.Cast<string>().OrderBy(x => x).ToArray(); }
            catch { return new string[0]; }
        }
        private bool PrinterReady() {
            if (!ready || String.IsNullOrWhiteSpace(selectedName)) return false;
            try { return InstalledPrinters().Contains(selectedName, StringComparer.Ordinal) && new PrinterSettings { PrinterName = selectedName }.IsValid; }
            catch { return false; }
        }
        private void RefreshPrinters() {
            loadingPrinters = true;
            try {
                var names = InstalledPrinters();
                if (String.IsNullOrEmpty(selectedName)) {
                    selectedName = names.FirstOrDefault(x => x.IndexOf("TM-T20", StringComparison.OrdinalIgnoreCase) >= 0) ?? "";
                    if (selectedName.Length > 0) SavePreference("Printer", selectedName);
                }
                printer.Items.Clear(); printer.Items.AddRange(names.Cast<object>().ToArray());
                printer.SelectedIndex = Array.IndexOf(names, selectedName);
                // An unplugged or removed saved printer never silently redirects to another.
            } finally { loadingPrinters = false; }
            UpdateStatus();
        }
        private void UpdateStatus() {
            if (!ready) { status.Text = "Inicializando central…"; return; }
            var available = PrinterReady();
            status.Text = connection + "  |  " + (printing ? "Enviando ao Windows…" : available ? "Impressora selecionada" : "Impressora indisponível");
            tray.Text = connected ? "Ultrabrasa Print · página carregada" : "Ultrabrasa Print · reconectando";
        }
        private async Task InitializeAsync() {
            try {
                var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "UltrabrasaPrint", "WebView2");
                var environment = await CoreWebView2Environment.CreateAsync(null, folder);
                await station.EnsureCoreWebView2Async(environment);
                await receipt.EnsureCoreWebView2Async(environment);
                var main = station.CoreWebView2;
                main.Settings.AreHostObjectsAllowed = false;
                main.Settings.AreDevToolsEnabled = false;
                main.Settings.AreDefaultContextMenusEnabled = false;
                main.Settings.IsPasswordAutosaveEnabled = false;
                main.Settings.IsGeneralAutofillEnabled = false;
                main.NavigationStarting += (_, e) => { if (!IsStationUrl(e.Uri)) e.Cancel = true; else { navigating = true; connected = false; connection = "Conectando ao servidor…"; UpdateStatus(); } };
                main.NewWindowRequested += (_, e) => e.Handled = true;
                main.DownloadStarting += (_, e) => e.Cancel = true;
                main.NavigationCompleted += (_, e) => {
                    navigating = false;
                    if (!e.IsSuccess || e.HttpStatusCode >= 400) {
                        connected = false; retryNavigation = true; failures = Math.Min(failures+1,5);
                        nextNavigation = DateTime.UtcNow.AddSeconds(Math.Min(60, 5 * Math.Pow(2,failures-1)));
                        connection = e.HttpStatusCode >= 400 ? "Servidor HTTP " + e.HttpStatusCode + " · nova tentativa" : "Conexão da página interrompida · nova tentativa";
                    } else {
                        connected = true; retryNavigation = false; failures = 0;
                        connection = "Página conectada";
                    }
                    UpdateStatus();
                };
                main.ProcessFailed += (_, e) => { connected=false; navigating=false; retryNavigation=true; connection="Página interrompida · recuperando"; nextNavigation=DateTime.UtcNow.AddSeconds(5); UpdateStatus(); };
                main.WebMessageReceived += OnMessage;
                await main.AddScriptToExecuteOnDocumentCreatedAsync(BridgeScript);
                var render = receipt.CoreWebView2;
                render.Settings.IsScriptEnabled = false;
                render.Settings.IsWebMessageEnabled = false;
                render.Settings.AreHostObjectsAllowed = false;
                render.Settings.AreDefaultScriptDialogsEnabled = false;
                render.Settings.AreDevToolsEnabled = false;
                render.NavigationStarting += (_, e) => { if (!loadingReceipt || !(e.Uri == "about:blank" || e.Uri.StartsWith("data:text/html", StringComparison.OrdinalIgnoreCase))) e.Cancel = true; };
                render.NewWindowRequested += (_, e) => e.Handled = true;
                render.DownloadStarting += (_, e) => e.Cancel = true;
                // No external requests from a receipt, including malicious markup.
                foreach (var pattern in new[] { "http://*", "https://*", "file://*" })
                    render.AddWebResourceRequestedFilter(pattern, CoreWebView2WebResourceContext.All);
                render.WebResourceRequested += (_, e) => e.Response = environment.CreateWebResourceResponse(new MemoryStream(new byte[0]), 403, "Forbidden", "Content-Type: text/plain");
                ready = true; UpdateStatus(); main.Navigate(StationUrl); heartbeat.Start();
                if (minimizedOnStart) Hide();
            } catch {
                status.Text = "Não foi possível iniciar. Verifique se o Microsoft Edge WebView2 Runtime está instalado.";
                MessageBox.Show(status.Text + "\nFeche e abra o aplicativo novamente.", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }
        private void OnHeartbeat() {
            if (!ready || IsDisposed) return;
            ticks++;
            if (ticks % 3 == 0) RefreshPrinters();
            if (retryNavigation && !navigating && !printing && DateTime.UtcNow >= nextNavigation) { TryReconnect(); return; }
            if (IsStationUrl(station.CoreWebView2.Source)) {
                // Native timer prompts the isolated worker even when the window is in the tray.
                try { station.CoreWebView2.PostWebMessageAsJson("{\"event\":\"wake\"}"); } catch { }
            }
        }
        private void TryReconnect() {
            if (!ready || navigating || printing || IsDisposed) return;
            nextNavigation=DateTime.UtcNow.AddSeconds(15);
            try { station.CoreWebView2.Navigate(StationUrl); } catch { navigating=false; retryNavigation=true; connected=false; connection="Reconexão pendente · reabra se persistir"; UpdateStatus(); }
        }
        private void Reply(string id, bool ok, bool available = false, string error = null) {
            if (IsDisposed || !IsStationUrl(station.CoreWebView2.Source)) return;
            try { station.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { id, ok, ready = available, printerAvailable = PrinterReady(), printing, error })); } catch { }
        }
        private async void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
            if (!IsStationUrl(e.Source) || !IsStationUrl(station.CoreWebView2.Source) || !ready) return;
            string requestId = null;
            try {
                var raw = e.WebMessageAsJson;
                if (raw.Length > 440000) return;
                var msg = json.Deserialize<Dictionary<string, object>>(raw);
                if (!msg.TryGetValue("id", out var id) || !(id is string textId) || !Guid.TryParse(textId, out _)) return;
                requestId = textId;
                if (!msg.TryGetValue("action", out var action)) return;
                if (Equals(action, "ready")) { Reply(requestId, true, PrinterReady() && !printing); return; }
                if (!Equals(action, "print")) { Reply(requestId, false, error: "Ação inválida."); return; }
                if (printing || !PrinterReady()) { Reply(requestId, false, error: "Impressora indisponível ou ocupada."); return; }
                if (!msg.TryGetValue("html", out var h) || !(h is string html) || html.Length > 300000 || !html.StartsWith("<!doctype html>", StringComparison.OrdinalIgnoreCase) || !html.Contains("<title>Cupom Ultraconnect</title>") ||
                    !msg.TryGetValue("paperWidth", out var w) || !(w is int width) || (width != 58 && width != 80)) {
                    Reply(requestId, false, error: "Cupom inválido."); return;
                }
                var target = selectedName; // fixed for the whole job; never default silently
                printing = true; printer.Enabled = false; UpdateStatus();
                try {
                    await LoadReceiptAsync(html);
                    if (!IsStationUrl(station.CoreWebView2.Source) || !InstalledPrinters().Contains(target, StringComparer.Ordinal)) throw new InvalidOperationException("Impressora ou central indisponível.");
                    var settings = receipt.CoreWebView2.Environment.CreatePrintSettings();
                    settings.PrinterName = target;
                    settings.ShouldPrintBackgrounds = true;
                    settings.ShouldPrintHeaderAndFooter = false;
                    settings.MarginTop = 0; settings.MarginBottom = 0; settings.MarginLeft = 0; settings.MarginRight = 0;
                    settings.Copies = 1;
                    // The Epson driver owns the continuous-paper size (80 mm).
                    var outcome = await receipt.CoreWebView2.PrintAsync(settings);
                    if (outcome != CoreWebView2PrintStatus.Succeeded) throw new InvalidOperationException("O Windows não confirmou o envio. Confira a impressora.");
                    Reply(requestId, true);
                } finally {
                    try { await LoadReceiptAsync("<!doctype html><html><head></head><body></body></html>"); } catch { }
                    printing = false; printer.Enabled = true; UpdateStatus();
                }
            } catch {
                if (requestId != null) Reply(requestId, false, error: "Envio não confirmado. Confira a Epson e a fila antes de reenviar.");
            }
        }
        private async Task LoadReceiptAsync(string html) {
            var completion = new TaskCompletionSource<bool>();
            ulong? navigationId = null;
            EventHandler<CoreWebView2NavigationStartingEventArgs> starting = (_, e) => { if (e.Uri == "about:blank" || e.Uri.StartsWith("data:text/html", StringComparison.OrdinalIgnoreCase)) navigationId = e.NavigationId; };
            EventHandler<CoreWebView2NavigationCompletedEventArgs> handler = (_, e) => { if (navigationId == e.NavigationId) completion.TrySetResult(e.IsSuccess); };
            receipt.CoreWebView2.NavigationStarting += starting;
            receipt.CoreWebView2.NavigationCompleted += handler;
            loadingReceipt = true;
            try {
                // Insert restrictive policy before the prepared receipt's styles; no script, network, form or frame.
                const string csp = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'none'; frame-src 'none'; form-action 'none'\">";
                int head = html.IndexOf("<head>", StringComparison.OrdinalIgnoreCase);
                if (head < 0) throw new InvalidOperationException();
                receipt.CoreWebView2.NavigateToString(html.Insert(head + 6, csp));
                var completed = await Task.WhenAny(completion.Task, Task.Delay(15000));
                if (completed != completion.Task || !completion.Task.Result) throw new InvalidOperationException("O cupom não foi preparado.");
            } finally { loadingReceipt = false; receipt.CoreWebView2.NavigationStarting -= starting; receipt.CoreWebView2.NavigationCompleted -= handler; }
        }
    }
}
