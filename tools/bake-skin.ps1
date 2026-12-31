# Blends the two MakeHuman skins (CC0) into one evenly lit skin that the game tints, plus a small eye picture.
Add-Type -ReferencedAssemblies System.Drawing,System.Core -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Drawing2D; using System.Drawing.Imaging; using System.Linq; using System.Runtime.InteropServices;
public static class Skin {
  static Bitmap Small(string f, int n) { var a = new Bitmap(f); var b = new Bitmap(n, n, PixelFormat.Format24bppRgb); using (var g = Graphics.FromImage(b)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality; g.DrawImage(a, 0, 0, n, n); } return b; }
  static byte[] Read(Bitmap b) { var d = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadOnly, b.PixelFormat); var o = new byte[d.Stride * b.Height]; Marshal.Copy(d.Scan0, o, 0, o.Length); b.UnlockBits(d); return o; }
  static void Save(Bitmap b, string f, long q) { var p = new EncoderParameters(1); p.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, q); b.Save(f, ImageCodecInfo.GetImageEncoders().First(e => e.MimeType == "image/jpeg"), p); }
  public static void Bake(string from, string to) {
    const int N = 2048, Z = N / 1024; var a = Read(Small(from + "/skin_light.png", N)); var b = Read(Small(from + "/skin_dark.png", N)); int row = N * 3;
    Func<byte[], double[]> chest = p => { var s = new double[3]; int c = 0; for (int y = 340 * Z; y < 420 * Z; y++) for (int x = 330 * Z; x < 440 * Z; x++) { for (int k = 0; k < 3; k++) s[k] += p[y * row + x * 3 + k]; c++; } return s.Select(v => v / c).ToArray(); };
    var ma = chest(a); var mb = chest(b); var o = new byte[a.Length];
    // Each skin is divided by its own chest colour, so only the detail is mixed.
    for (int i = 0; i < o.Length; i++) { int k = i % 3; double v = 0.5 * Math.Min(1.15, a[i] / ma[k]) + 0.5 * Math.Min(1.25, b[i] / mb[k]); o[i] = (byte)Math.Max(0, Math.Min(255, 205 * v)); }
    var r = new Bitmap(N, N, PixelFormat.Format24bppRgb); var d = r.LockBits(new Rectangle(0, 0, N, N), ImageLockMode.WriteOnly, r.PixelFormat); Marshal.Copy(o, 0, d.Scan0, o.Length); r.UnlockBits(d);
    Save(r, to + "/skin.jpg", 84); Save(Small(from + "/brown_eye.png", 512), to + "/eye.jpg", 90);
  }
}
'@
$root = Split-Path $PSScriptRoot
[Skin]::Bake("$root/art/makehuman", "$root/client/public")
