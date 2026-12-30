using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

namespace UltrabrasaPrint {
    internal sealed partial class StationForm {
        private static readonly Color ShellBackground = Color.FromArgb(16, 19, 24);
        private static readonly Color Surface = Color.FromArgb(26, 30, 37);
        private static readonly Color Line = Color.FromArgb(45, 51, 61);
        private static readonly Color Primary = Color.FromArgb(247, 248, 250);
        private static readonly Color Muted = Color.FromArgb(164, 174, 188);
        private static readonly Color Accent = Color.FromArgb(250, 126, 50);
        private static readonly Color Good = Color.FromArgb(76, 201, 147);
        private static readonly Color Warning = Color.FromArgb(250, 190, 95);
        private Panel stage, fallback;
        private Label pageStateLabel, printerStateLabel, fallbackTitle, fallbackDetail;
        private Button reconnectButton, fallbackRetryButton;

        private static Stream BrandResource(string filename) {
            return Assembly.GetExecutingAssembly().GetManifestResourceStream("UltrabrasaPrint." + filename)
                ?? throw new InvalidOperationException("Recurso de identidade visual não encontrado.");
        }
        private static Icon LoadBrandIcon() {
            using (var stream = BrandResource("app.ico"))
            using (var icon = new Icon(stream, 64, 64)) return (Icon)icon.Clone();
        }
        private static Image LoadBrandImage() {
            using (var stream = BrandResource("brand.png"))
            using (var image = Image.FromStream(stream)) return new Bitmap(image);
        }
        private static Label TextLabel(string text, float size, Color color, bool strong = false) {
            return new Label {
                Text = text, ForeColor = color, Font = new Font("Segoe UI", size, strong ? FontStyle.Bold : FontStyle.Regular),
                AutoSize = false, Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleLeft, AutoEllipsis = true,
                Margin = new Padding(0)
            };
        }
        private static Button NativeButton(string text, bool primary = false) {
            var button = new Button {
                Text = text, AutoSize = false, Dock = DockStyle.Fill, FlatStyle = FlatStyle.Flat,
                BackColor = primary ? Accent : Surface, ForeColor = primary ? ShellBackground : Primary,
                Font = new Font("Segoe UI", 9F, FontStyle.Bold), Margin = new Padding(5,0,0,0),
                Cursor = Cursors.Hand, UseVisualStyleBackColor = false
            };
            button.FlatAppearance.BorderColor = primary ? Accent : Line;
            button.FlatAppearance.MouseOverBackColor = primary ? Color.FromArgb(255, 154, 86) : Line;
            return button;
        }
        private void BuildShell() {
            SuspendLayout();
            var shell = new TableLayoutPanel {
                Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 4,
                BackColor = ShellBackground, Margin = new Padding(0), Padding = new Padding(0)
            };
            shell.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            shell.RowStyles.Add(new RowStyle(SizeType.Absolute, 83));
            shell.RowStyles.Add(new RowStyle(SizeType.Absolute, 104));
            shell.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            shell.RowStyles.Add(new RowStyle(SizeType.Absolute, 32));
            Controls.Add(shell);

            // Brand remains visible even when the network or hosted page is unavailable.
            var header = new TableLayoutPanel {
                Dock = DockStyle.Fill, ColumnCount = 3, RowCount = 2, BackColor = Surface,
                Padding = new Padding(16, 9, 16, 9), Margin = new Padding(0,0,0,1)
            };
            header.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 76));
            header.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            header.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 94));
            header.RowStyles.Add(new RowStyle(SizeType.Percent, 60));
            header.RowStyles.Add(new RowStyle(SizeType.Percent, 40));
            brandImage = LoadBrandImage();
            var logo = new PictureBox { Image = brandImage, SizeMode = PictureBoxSizeMode.Zoom, Dock = DockStyle.Fill, Margin = new Padding(0,0,10,0), AccessibleName = "Logo Ultraconnect Sabor e Brasa" };
            header.Controls.Add(logo, 0, 0); header.SetRowSpan(logo, 2);
            header.Controls.Add(TextLabel("Ultrabrasa Print", 18F, Primary, true), 1, 0);
            header.Controls.Add(TextLabel("Central de impressão remota", 9F, Muted), 1, 1);
            var edition = TextLabel("WINDOWS\n2.2", 9F, Accent, true);
            edition.TextAlign = ContentAlignment.MiddleRight;
            header.Controls.Add(edition, 2, 0); header.SetRowSpan(edition, 2);
            shell.Controls.Add(header, 0, 0);

            var tools = new TableLayoutPanel {
                Dock = DockStyle.Fill, ColumnCount = 3, RowCount = 3,
                BackColor = Surface, Margin = new Padding(12,6,12,6), Padding = new Padding(12,5,12,5)
            };
            tools.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            tools.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 95));
            tools.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 106));
            tools.RowStyles.Add(new RowStyle(SizeType.Absolute, 20));
            tools.RowStyles.Add(new RowStyle(SizeType.Absolute, 33));
            tools.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            var title = TextLabel("Impressora do Windows", 9F, Muted, true);
            tools.Controls.Add(title,0,0); tools.SetColumnSpan(title,3);
            printer.Dock = DockStyle.Fill; printer.Margin = new Padding(0,2,0,0);
            printer.BackColor = ShellBackground; printer.ForeColor = Primary; printer.FlatStyle = FlatStyle.Flat;
            printer.AccessibleName = "Impressora instalada no Windows";
            var refresh = NativeButton("Atualizar");
            reconnectButton = NativeButton("Reconectar", true);
            refresh.Click += (_, __) => RefreshPrinters();
            reconnectButton.Click += (_, __) => RequestReconnect();
            tools.Controls.Add(printer, 0, 1); tools.Controls.Add(refresh, 1, 1); tools.Controls.Add(reconnectButton, 2, 1);
            startup.ForeColor = Muted; startup.Margin = new Padding(0,3,0,0); startup.Dock = DockStyle.Fill;
            tools.Controls.Add(startup, 0, 2);
            printerStateLabel = TextLabel("Verificando driver", 8.5F, Muted);
            printerStateLabel.TextAlign = ContentAlignment.MiddleRight;
            tools.Controls.Add(printerStateLabel, 1, 2); tools.SetColumnSpan(printerStateLabel,2);
            shell.Controls.Add(tools,0,1);

            // Receipt WebView stays behind the actual page. The local panel is a
            // separate native surface, not a second website or a source of print jobs.
            stage = new Panel { Dock = DockStyle.Fill, BackColor = ShellBackground, Margin = new Padding(0) };
            station.DefaultBackgroundColor = ShellBackground;
            stage.Controls.Add(receipt);
            stage.Controls.Add(station);
            station.BringToFront();
            fallback = new Panel { Dock = DockStyle.Fill, BackColor = ShellBackground, Padding = new Padding(20) };
            stage.Controls.Add(fallback);
            fallback.BringToFront();
            shell.Controls.Add(stage, 0, 2);

            var center = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 3, BackColor = ShellBackground };
            center.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            center.RowStyles.Add(new RowStyle(SizeType.Percent, 50));
            center.RowStyles.Add(new RowStyle(SizeType.Absolute, 248));
            center.RowStyles.Add(new RowStyle(SizeType.Percent, 50));
            // Use width from the window, without clipping at minimum size.
            var message = new TableLayoutPanel {
                Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 5, BackColor = Surface,
                Padding = new Padding(20,18,20,16), Margin = new Padding(0)
            };
            message.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            message.RowStyles.Add(new RowStyle(SizeType.Absolute, 32));
            message.RowStyles.Add(new RowStyle(SizeType.Absolute, 42));
            message.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            message.RowStyles.Add(new RowStyle(SizeType.Absolute, 37));
            message.RowStyles.Add(new RowStyle(SizeType.Absolute, 36));
            pageStateLabel = TextLabel("●  CONECTANDO", 9F, Warning, true);
            fallbackTitle = TextLabel("Abrindo central segura", 17F, Primary, true);
            fallbackDetail = TextLabel(detail, 10F, Muted);
            fallbackDetail.AutoEllipsis = false;
            fallbackRetryButton = NativeButton("Tentar reconectar", true);
            fallbackRetryButton.Margin = new Padding(0);
            fallbackRetryButton.Click += (_, __) => RequestReconnect();
            var localHint = TextLabel("A fila permanece no servidor. Não reenvie pedidos sem conferir.", 8.5F, Muted);
            message.Controls.Add(pageStateLabel,0,0); message.Controls.Add(fallbackTitle,0,1);
            message.Controls.Add(fallbackDetail,0,2); message.Controls.Add(fallbackRetryButton,0,3); message.Controls.Add(localHint,0,4);
            center.Controls.Add(message,0,1);
            fallback.Controls.Add(center);

            status.Dock = DockStyle.Fill; status.Margin = new Padding(0); status.Padding = new Padding(14,0,14,0);
            status.Font = new Font("Segoe UI", 8.5F); status.TextAlign = ContentAlignment.MiddleLeft;
            status.BackColor = Surface; status.ForeColor = Muted; status.AutoEllipsis = true;
            shell.Controls.Add(status,0,3);
            ResumeLayout(true);
        }
        private void UpdateShell(bool available) {
            printerStateLabel.Text = printing ? "●  Enviando cupom" : available ? "●  Driver selecionado" : "●  Driver indisponível";
            printerStateLabel.ForeColor = printing ? Accent : available ? Good : Warning;
            var canReconnect = ready && !printing && !navigating;
            reconnectButton.Enabled = canReconnect;
            fallbackRetryButton.Enabled = canReconnect;
            if (connected) {
                fallback.Visible = false;
                station.BringToFront();
                status.ForeColor = available ? Good : Warning;
            } else {
                fallback.Visible = true;
                fallback.BringToFront();
                pageStateLabel.Text = retryNavigation ? "●  RECONECTANDO" : ready ? "●  CONECTANDO" : "●  INICIALIZAÇÃO";
                pageStateLabel.ForeColor = Warning;
                fallbackTitle.Text = connection;
                fallbackDetail.Text = detail;
                status.ForeColor = Warning;
            }
        }
    }
}
