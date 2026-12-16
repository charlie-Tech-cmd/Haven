$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$repositoryRoot = if ($PSScriptRoot) {
  [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
} else {
  (Get-Location).Path
}
$publicDirectory = Join-Path $repositoryRoot 'public'
$master = [System.Drawing.Bitmap]::new(512, 512)
$graphics = [System.Drawing.Graphics]::FromImage($master)
$roofPen = [System.Drawing.Pen]::new(
  [System.Drawing.Color]::FromArgb(245, 189, 99),
  32
)
$letterPen = [System.Drawing.Pen]::new(
  [System.Drawing.Color]::FromArgb(253, 252, 248),
  32
)
$basePen = [System.Drawing.Pen]::new(
  [System.Drawing.Color]::FromArgb(200, 88, 53),
  20
)

try {
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $graphics.Clear([System.Drawing.Color]::FromArgb(24, 51, 44))
  foreach ($pen in @($roofPen, $letterPen, $basePen)) {
    $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  }

  $graphics.DrawLine($roofPen, 96, 216, 256, 88)
  $graphics.DrawLine($roofPen, 256, 88, 416, 216)
  $graphics.DrawLine($letterPen, 160, 224, 160, 420)
  $graphics.DrawLine($letterPen, 352, 224, 352, 420)
  $graphics.DrawLine($letterPen, 160, 320, 352, 320)
  $graphics.DrawLine($basePen, 120, 436, 392, 436)

  $icons = @{
    'favicon-16x16.png' = 16
    'favicon-32x32.png' = 32
    'apple-touch-icon.png' = 180
    'android-chrome-192x192.png' = 192
    'android-chrome-512x512.png' = 512
  }

  foreach ($icon in $icons.GetEnumerator()) {
    $size = $icon.Value
    $image = [System.Drawing.Bitmap]::new($size, $size)
    $imageGraphics = [System.Drawing.Graphics]::FromImage($image)
    try {
      $image.SetResolution(96, 96)
      $imageGraphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
      $imageGraphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $imageGraphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
      $imageGraphics.DrawImage($master, 0, 0, $size, $size)
      $image.Save(
        (Join-Path $publicDirectory $icon.Key),
        [System.Drawing.Imaging.ImageFormat]::Png
      )
    }
    finally {
      $imageGraphics.Dispose()
      $image.Dispose()
    }
  }

  $pngBytes = [System.IO.File]::ReadAllBytes(
    (Join-Path $publicDirectory 'favicon-32x32.png')
  )
  $stream = [System.IO.MemoryStream]::new()
  $writer = [System.IO.BinaryWriter]::new($stream)
  try {
    $writer.Write([UInt16]0)
    $writer.Write([UInt16]1)
    $writer.Write([UInt16]1)
    $writer.Write([Byte]32)
    $writer.Write([Byte]32)
    $writer.Write([Byte]0)
    $writer.Write([Byte]0)
    $writer.Write([UInt16]1)
    $writer.Write([UInt16]32)
    $writer.Write([UInt32]$pngBytes.Length)
    $writer.Write([UInt32]22)
    $writer.Write($pngBytes)
    [System.IO.File]::WriteAllBytes(
      (Join-Path $publicDirectory 'favicon.ico'),
      $stream.ToArray()
    )
  }
  finally {
    $writer.Dispose()
    $stream.Dispose()
  }
}
finally {
  $roofPen.Dispose()
  $letterPen.Dispose()
  $basePen.Dispose()
  $graphics.Dispose()
  $master.Dispose()
}
