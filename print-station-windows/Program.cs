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
        private static int Main(string[] args) {
            if (args.Contains("--self-test")) return StationForm.SelfTest();
            using (var mutex = new Mutex(true, @"Local\UltrabrasaPrint_v1", out bool first)) {
                if (!first) {
                    if (args.Contains("--minimized")) return 0;
                    MessageBox.Show("O Ultrabrasa Print já está aberto. Procure o ícone perto do relógio do Windows.", "Ultrabrasa Print");
                    return 0;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new StationForm(args.Contains("--minimized")));
                GC.KeepAlive(mutex);
            }
            return 0;
        }
    }

    internal sealed partial class StationForm : Form {
        // The former lovable.app address redirects to this canonical production route.
        // Navigate directly; never allow arbitrary redirected origins or paths.
        private const string StationOrigin = "https://ultraconnectbrasa.com.br";
        private const string StationPath = "/print-station";
        private const string StationUrl = StationOrigin + StationPath;
        private const string PrefKey = @"Software\UltrabrasaPrint";
        private const string StartupKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string StartupName = "UltrabrasaPrint";
        private const string BridgeScript = @"if(window.top===window && location.origin==='" + StationOrigin + @"' && location.pathname==='" + StationPath + @"' && !location.search && !location.hash){Object.defineProperty(window,'__ultrabrasaPrintV1',{value:true,writable:false,configurable:false});}";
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
        private readonly Icon appIcon = LoadBrandIcon();
        private Image brandImage;
        private bool pageResponsive;
        private DateTime pageDeadline = DateTime.MaxValue;
        private DateTime lastPageResponse = DateTime.MinValue;
        private ulong? navigationId;
        private string detail = "Preparando ambiente de impressão do Windows.";
        private string selectedName = "";

        internal StationForm(bool minimized) {
            minimizedOnStart = minimized;
            Text = "Ultrabrasa Print 2.2";
            Font = new Font("Segoe UI", 10F);
            BackColor = ShellBackground;
            AutoScaleMode = AutoScaleMode.Dpi;
            StartPosition = FormStartPosition.CenterScreen;
            Size = new Size(740, 850);
            MinimumSize = new Size(560, 630);
            Icon = appIcon; tray.Icon = appIcon;
            BuildShell();
            selectedName = ReadPreference("Printer");
            RefreshPrinters();
            startupLoading = true;
            // Default to automatic startup on first open of this version. Preserve an
            // explicit opt-out made here and repair the path when upgraded/moved.
            startup.Checked = ReadPreference("StartupEnabled") != "false";
            startupLoading = false;
            printer.SelectedIndexChanged += (_, __) => {
                if (loadingPrinters) return;
                selectedName = printer.SelectedItem as string ?? "";
                SavePreference("Printer", selectedName);
                UpdateStatus();
            };
            startup.CheckedChanged += (_, __) => SetStartup();
            SetStartup();
            var menu = new ContextMenuStrip();
            menu.Items.Add("Abrir central", null, (_, __) => RestoreWindow());
            menu.Items.Add("Atualizar impressoras", null, (_, __) => RefreshPrinters());
            menu.Items.Add("Reconectar central", null, (_, __) => RequestReconnect());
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
            FormClosed += (_, __) => { heartbeat.Stop(); tray.Visible = false; tray.Dispose(); appIcon.Dispose(); brandImage?.Dispose(); };
            heartbeat.Tick += (_, __) => OnHeartbeat();
            Shown += async (_, __) => await InitializeAsync();
        }

        private static bool IsStationUrl(string value) {
            return String.Equals(value, StationUrl, StringComparison.Ordinal);
        }
        internal static int SelfTest() {
            try {
                if (!IsStationUrl("https://ultraconnectbrasa.com.br/print-station")) return 1;
                foreach (var unsafeUrl in new[] {
                    null, "http://ultraconnectbrasa.com.br/print-station",
                    "https://ultrabrasa.lovable.app/print-station",
                    "https://ultraconnectbrasa.com.br.evil.example/print-station",
                    "https://ultraconnectbrasa.com.br:8443/print-station",
                    "https://user@ultraconnectbrasa.com.br/print-station",
                    StationUrl + "/other", StationUrl + "?other=1", StationUrl + "#other"
                }) if (IsStationUrl(unsafeUrl)) return 2;
                if (!BridgeScript.Contains(StationOrigin) || !BridgeScript.Contains(StationPath)) return 3;
                using (var icon = LoadBrandIcon())
                using (var image = LoadBrandImage()) {
                    if (icon.Width < 16 || image.Width != 256 || image.Height != 256) return 4;
                }
                return 0;
            } catch { return 5; }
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
                    SavePreference("StartupEnabled", startup.Checked ? "true" : "false");
                }
            } catch {
                startupLoading = true; startup.Checked = false; startupLoading = false;
                MessageBox.Show("Não foi possível configurar a inicialização automática do Windows. Verifique a permissão do usuário.", Text);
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
            var available = PrinterReady();
            status.Text = connection + "  |  " + (printing ? "Enviando ao Windows…" : available ? "Driver selecionado" : "Driver indisponível");
            tray.Text = connected ? "Ultrabrasa Print · central carregada" : "Ultrabrasa Print · reconectando";
            UpdateShell(available);
        }
        private void ScheduleReconnect(string summary, string reason) {
            connected = false; pageResponsive = false; retryNavigation = true;
            failures = Math.Min(failures + 1, 5);
            nextNavigation = DateTime.UtcNow.AddSeconds(Math.Min(60, 5 * Math.Pow(2, failures - 1)));
            connection = summary;
            detail = reason;
            UpdateStatus();
        }
        private void RequestReconnect() {
            if (!ready || printing || navigating) return;
            nextNavigation = DateTime.MinValue;
            retryNavigation = true;
            TryReconnect();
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
                main.NavigationStarting += (_, e) => {
                    if (!IsStationUrl(e.Uri)) {
                        e.Cancel = true;
                        navigating = false;
                        ScheduleReconnect("Endereço não autorizado", "A central tentou abrir outro endereço. A navegação foi bloqueada por segurança.");
                        return;
                    }
                    navigationId = e.NavigationId;
                    navigating = true; connected = false; pageResponsive = false;
                    pageDeadline = DateTime.UtcNow.AddSeconds(30);
                    connection = "Conectando à central…";
                    detail = "Abrindo ultraconnectbrasa.com.br/print-station";
                    UpdateStatus();
                };
                main.NewWindowRequested += (_, e) => e.Handled = true;
                main.DownloadStarting += (_, e) => e.Cancel = true;
                main.NavigationCompleted += (_, e) => {
                    if (navigationId != e.NavigationId) return;
                    navigating = false;
                    if (!e.IsSuccess || e.HttpStatusCode >= 400 || !IsStationUrl(main.Source)) {
                        ScheduleReconnect("Central indisponível · nova tentativa",
                            e.HttpStatusCode >= 400 ? "Resposta HTTP " + e.HttpStatusCode + ". A central tentará se conectar novamente."
                            : "Falha na navegação: " + e.WebErrorStatus + ". A central tentará se conectar novamente.");
                        return;
                    }
                    retryNavigation = false;
                    pageDeadline = DateTime.UtcNow.AddSeconds(30);
                    if (pageResponsive) MarkPageResponsive();
                    else {
                        connection = "Carregando a central…";
                        detail = "Aguardando a resposta da interface segura.";
                        UpdateStatus();
                    }
                };
                main.ProcessFailed += (_, e) => {
                    navigating = false;
                    ScheduleReconnect("Página interrompida · recuperando", "Falha do WebView2: " + e.ProcessFailedKind + ". Se persistir, encerre o aplicativo pelo ícone e abra novamente.");
                };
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
                ready = true; UpdateStatus(); heartbeat.Start(); TryReconnect();
                if (minimizedOnStart) Hide();
            } catch {
                connection = "Não foi possível iniciar";
                detail = "Verifique o Microsoft Edge WebView2 Runtime. Encerre e abra o aplicativo novamente após conferir.";
                UpdateStatus();
            }
        }
        private void MarkPageResponsive() {
            pageResponsive = true;
            lastPageResponse = DateTime.UtcNow;
            if (navigating) return;
            connected = true; retryNavigation = false; failures = 0;
            connection = "Central carregada";
            detail = "Interface local respondeu. Confira a conexão do servidor e a fila abaixo.";
            UpdateStatus();
        }
        private void OnHeartbeat() {
            if (!ready || IsDisposed) return;
            ticks++;
            if (ticks % 3 == 0) RefreshPrinters();
            var now = DateTime.UtcNow;
            // Do not reload while a receipt is in flight; the existing lease prevents replay.
            if (!printing && navigating && now >= pageDeadline) {
                navigating = false; navigationId = null;
                try { station.CoreWebView2.Stop(); } catch { }
                ScheduleReconnect("Central demorou a responder", "A abertura excedeu 30 segundos. Uma nova tentativa será feita automaticamente.");
                return;
            }
            if (!printing && !navigating && !retryNavigation &&
                ((!connected && now >= pageDeadline) || (connected && now-lastPageResponse >= TimeSpan.FromSeconds(45)))) {
                ScheduleReconnect("Interface sem resposta", "A página não respondeu ao aplicativo. Reconectando automaticamente.");
                return;
            }
            if (retryNavigation && !navigating && !printing && now >= nextNavigation) { TryReconnect(); return; }
            if (IsStationUrl(station.CoreWebView2.Source)) {
                // Native timer prompts the isolated worker even when the window is in the tray.
                try { station.CoreWebView2.PostWebMessageAsJson("{\"event\":\"wake\"}"); } catch { }
            }
        }
        private void TryReconnect() {
            if (!ready || navigating || printing || IsDisposed) return;
            nextNavigation = DateTime.UtcNow.AddSeconds(15);
            connected = false; pageResponsive = false;
            connection = "Conectando à central…";
            detail = "Abrindo a página segura da Ultrabrasa.";
            UpdateStatus();
            try { station.CoreWebView2.Navigate(StationUrl); }
            catch { navigating = false; ScheduleReconnect("Reconexão pendente", "Não foi possível abrir a central. Se persistir, encerre e abra novamente."); }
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
                if (Equals(action, "ready")) { MarkPageResponsive(); Reply(requestId, true, PrinterReady() && !printing); return; }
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

