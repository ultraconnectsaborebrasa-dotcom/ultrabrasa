# The owner-supplied logo is already converted to a multi-resolution Windows ICO.
# Validate the checked-in resources rather than overwriting them with a generic icon.
foreach ($asset in @('app.ico','brand.png')) {
    $path = Join-Path $PSScriptRoot $asset
    if (!(Test-Path $path) -or (Get-Item $path).Length -eq 0) { throw "Brand resource missing: $asset" }
}
