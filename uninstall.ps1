$node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue
if (-not $node) {
    [Console]::Error.WriteLine("Agent Paddock: Node.js 20 or later is required. Add the node command to PATH.")
    exit 1
}
& $node.Source (Join-Path $PSScriptRoot 'installer/install.mjs') uninstall @args
exit $LASTEXITCODE
