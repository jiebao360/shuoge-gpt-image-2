using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

namespace ShuogeLauncher
{
    static class Program
    {
        [STAThread]
        static void Main()
        {
            try
            {
                string appDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                string ps1 = Path.Combine(appDir, "00_launcher", "AinaibaHub_GPT_Image2_Launcher.ps1");
                if (!File.Exists(ps1))
                {
                    MessageBox.Show("Launcher script not found:\n" + ps1, "Weichen Launcher");
                    return;
                }

                var psi = new ProcessStartInfo();
                psi.FileName = "powershell.exe";
                psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File \"" + ps1 + "\"";
                psi.WorkingDirectory = appDir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                Process.Start(psi);
            }
            catch (Exception ex)
            {
                MessageBox.Show(ex.Message, "Weichen Launcher");
            }
        }
    }
}
