# Build-only printer icon. The original Ultrabrasa logo is rendered by Brand in the hosted UI.
Add-Type -AssemblyName System.Drawing
$bitmap = New-Object System.Drawing.Bitmap 64,64
$g = [System.Drawing.Graphics]::FromImage($bitmap)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::Transparent)
$orange = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(224,99,32))
$white = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
try {
 $g.FillEllipse($orange,2,2,60,60)
 $g.FillRectangle($white,20,11,24,16)
 $g.FillRectangle($white,14,25,36,21)
 $g.FillRectangle($white,20,40,24,13)
 $g.FillRectangle($orange,23,43,18,2)
 $g.FillRectangle($orange,23,48,14,2)
 $g.FillEllipse($orange,42,29,4,4)
 $icon=[System.Drawing.Icon]::FromHandle($bitmap.GetHicon())
 $stream=[System.IO.File]::Create((Join-Path $PSScriptRoot 'app.ico'))
 try { $icon.Save($stream) } finally { $stream.Dispose(); $icon.Dispose() }
} finally { $g.Dispose(); $bitmap.Dispose(); $orange.Dispose(); $white.Dispose() }
