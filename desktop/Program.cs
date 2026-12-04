using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Fit")]
[assembly: AssemblyProduct("Fit")]
[assembly: AssemblyDescription("Fit — odżywianie, trening i progres")]
[assembly: AssemblyVersion("0.1.0.0")]

namespace FitDesktop
{
    internal static class Program
    {
        private const int DefaultPort = 4178;

        [STAThread]
        private static int Main(string[] args)
        {
            int port = DefaultPort;
            bool ipv4 = false;
            bool serveOnly = false;
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "--serve-only") serveOnly = true;
                else if (args[i] == "--ipv4") ipv4 = true;
                else if (args[i] == "--port" && i + 1 < args.Length &&
                    int.TryParse(args[++i], out port) && port > 1023 && port <= 65535) { }
                else return 2;
            }

            string origin = "http://" + (ipv4 ? "127.0.0.1" : "localhost") + ":" + port;
            string url = origin + "/Fit/";
            try
            {
                if (!serveOnly && LoopbackHost.IsFitServing(origin))
                {
                    BrowserWindow.Open(url);
                    return 0;
                }

                using (new LoopbackHost(port))
                {
                    if (serveOnly)
                    {
                        Application.Run();
                        return 0;
                    }

                    Application.EnableVisualStyles();
                    using (var app = new FitTray(url))
                    {
                        BrowserWindow.Open(url);
                        Application.Run(app);
                    }
                }
                return 0;
            }
            catch (HttpListenerException error)
            {
                if (serveOnly) return 1;
                if (LoopbackHost.IsFitServing(origin))
                {
                    OpenOrReport(url);
                    return 0;
                }
                ShowError("Nie można otworzyć Fit na lokalnym porcie " + port + ". " + error.Message);
            }
            catch (Exception error)
            {
                if (serveOnly) return 1;
                ShowError(error.Message);
            }
            return 1;
        }

        internal static void OpenOrReport(string url)
        {
            try { BrowserWindow.Open(url); }
            catch (Exception error) { ShowError(error.Message); }
        }

        private static void ShowError(string message)
        {
            MessageBox.Show(message, "Fit", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    internal sealed class FitTray : ApplicationContext
    {
        private readonly NotifyIcon icon;
        private readonly ContextMenuStrip menu;
        private readonly Icon fitIcon;
        private bool disposed;

        internal FitTray(string url)
        {
            fitIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            menu = new ContextMenuStrip();
            menu.Items.Add("Otwórz Fit", null, (sender, args) => Program.OpenOrReport(url));
            menu.Items.Add("Zakończ Fit w tle", null, (sender, args) => ExitThread());
            icon = new NotifyIcon
            {
                Icon = fitIcon ?? SystemIcons.Application,
                Text = "Fit",
                ContextMenuStrip = menu,
                Visible = true
            };
            icon.DoubleClick += (sender, args) => Program.OpenOrReport(url);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing && !disposed)
            {
                disposed = true;
                icon.Visible = false;
                icon.Dispose();
                menu.Dispose();
                if (fitIcon != null) fitIcon.Dispose();
            }
            base.Dispose(disposing);
        }
    }

    internal static class BrowserWindow
    {
        private static readonly string[] Products = { "Brave", "Chrome", "MSEdge" };

        internal static void Open(string url)
        {
            string browser = FindChromium();
            ProcessStartInfo start = browser == null
                ? new ProcessStartInfo(url) { UseShellExecute = true }
                : new ProcessStartInfo(browser, "--app=" + url) { UseShellExecute = false };
            try
            {
                using (Process.Start(start)) { }
            }
            catch (Win32Exception error)
            {
                throw new InvalidOperationException("Nie udało się otworzyć okna Fit. Sprawdź, czy przeglądarka jest dostępna.", error);
            }
        }

        private static string FindChromium()
        {
            const string association = @"HKEY_CURRENT_USER\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice";
            string preferred = Registry.GetValue(association, "ProgId", "") as string ?? "";
            foreach (string product in Products)
            {
                if (!preferred.StartsWith(product, StringComparison.OrdinalIgnoreCase)) continue;
                string path = FindBrowser(product);
                if (path != null) return path;
            }
            foreach (string product in Products)
            {
                string path = FindBrowser(product);
                if (path != null) return path;
            }
            return null;
        }

        private static string FindBrowser(string product)
        {
            string executable;
            string relative;
            switch (product)
            {
                case "Brave":
                    executable = "brave.exe";
                    relative = @"BraveSoftware\Brave-Browser\Application\brave.exe";
                    break;
                case "Chrome":
                    executable = "chrome.exe";
                    relative = @"Google\Chrome\Application\chrome.exe";
                    break;
                default:
                    executable = "msedge.exe";
                    relative = @"Microsoft\Edge\Application\msedge.exe";
                    break;
            }

            const string appPaths = @"\Software\Microsoft\Windows\CurrentVersion\App Paths\";
            foreach (string hive in new[] { "HKEY_CURRENT_USER", "HKEY_LOCAL_MACHINE" })
            {
                string path = Registry.GetValue(hive + appPaths + executable, "", "") as string;
                if (!String.IsNullOrEmpty(path) && File.Exists(path.Trim('"'))) return path.Trim('"');
            }

            foreach (var folder in new[] { Environment.SpecialFolder.LocalApplicationData,
                Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.ProgramFilesX86 })
            {
                string path = Path.Combine(Environment.GetFolderPath(folder), relative);
                if (File.Exists(path)) return path;
            }

            return null;
        }
    }
}
