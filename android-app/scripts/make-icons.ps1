# يولّد رموز أندرويد وشاشات البداية من رمز سكينة (android-app\icon\sakina-icon-1024.png).
# المصدر يُرسم من android-app\icon\icon.html بالأمر: ..\node_modules\electron\dist\electron.exe scripts\render-icon.cjs
param([string]$Root = (Resolve-Path "$PSScriptRoot\..\..").Path)
Add-Type -AssemblyName System.Drawing

$res = Join-Path $Root "android-app\android\app\src\main\res"
$srcPath = Join-Path $Root "android-app\icon\sakina-icon-1024.png"
if (-not (Test-Path $srcPath)) { throw "Icon source not found: $srcPath (run scripts\render-icon.cjs first)" }
$src = [System.Drawing.Image]::FromFile($srcPath)
$bgColor = [System.Drawing.ColorTranslator]::FromHtml("#101A3A")

function New-Canvas([int]$w, [int]$h, [System.Drawing.Color]$fill) {
    $bmp = New-Object System.Drawing.Bitmap $w, $h
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear($fill)
    return @($bmp, $g)
}

# رمز قديم/دائري (أندرويد 7): نقص الهوامش (800 بكسل من المركز) ليبدو المصحف والكتابة أكبر
function Save-Legacy([int]$size, [string]$path) {
    $c = New-Canvas $size $size $bgColor; $bmp = $c[0]; $g = $c[1]
    $srcRect = New-Object System.Drawing.Rectangle 112, 112, 800, 800
    $g.DrawImage($src, (New-Object System.Drawing.Rectangle 0, 0, $size, $size), $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
    $g.Dispose(); $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
}

# الطبقة الأمامية للرمز التكيفي (أندرويد 8+): الرسم مصغّر إلى 82% ليبقى كله داخل الدائرة الآمنة
function Save-Foreground([int]$size, [string]$path) {
    $c = New-Canvas $size $size $bgColor; $bmp = $c[0]; $g = $c[1]
    $s = [int]($size * 0.82); $o = [int](($size - $s) / 2)
    $g.DrawImage($src, $o, $o, $s, $s)
    $g.Dispose(); $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
}

$densities = @{ "mdpi" = 1.0; "hdpi" = 1.5; "xhdpi" = 2.0; "xxhdpi" = 3.0; "xxxhdpi" = 4.0 }
foreach ($d in $densities.Keys) {
    $f = $densities[$d]
    $dir = Join-Path $res "mipmap-$d"
    Save-Legacy ([int](48 * $f)) (Join-Path $dir "ic_launcher.png")
    Save-Legacy ([int](48 * $f)) (Join-Path $dir "ic_launcher_round.png")
    Save-Foreground ([int](108 * $f)) (Join-Path $dir "ic_launcher_foreground.png")
}

# شاشات البداية: خلفية سكينة الداكنة والرمز في المنتصف
Get-ChildItem $res -Recurse -Filter "splash.png" | ForEach-Object {
    $old = [System.Drawing.Image]::FromFile($_.FullName); $w = $old.Width; $h = $old.Height; $old.Dispose()
    $c = New-Canvas $w $h ([System.Drawing.ColorTranslator]::FromHtml("#0B1124")); $bmp = $c[0]; $g = $c[1]
    $side = [int]([Math]::Min($w, $h) * 0.42); $x = [int](($w - $side) / 2); $y = [int](($h - $side) / 2)
    $g.DrawImage($src, (New-Object System.Drawing.Rectangle $x, $y, $side, $side), (New-Object System.Drawing.Rectangle 112, 112, 800, 800), [System.Drawing.GraphicsUnit]::Pixel)
    $g.Dispose(); $bmp.Save($_.FullName, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
}

$src.Dispose()
Set-Content -Encoding UTF8 (Join-Path $res "values\ic_launcher_background.xml") '<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#101A3A</color>
</resources>'
"icons and splash screens generated from sakina-icon-1024.png"
