$ErrorActionPreference='Stop'
$base = Split-Path -Parent $PSScriptRoot
$docPath = Join-Path $base 'Khoa_luan_da_chinh_SharePoint.docx'
$pdfPath = Join-Path $PSScriptRoot 'final.pdf'
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
    $doc = $word.Documents.Open($docPath, $false, $false, $false)
    $doc.Fields.Update() | Out-Null
    foreach ($section in $doc.Sections) {
        foreach ($footer in $section.Footers) { $footer.Range.Fields.Update() | Out-Null }
    }
    $doc.Repaginate()
    $doc.Save()
    $doc.ExportAsFixedFormat($pdfPath,17)
    Write-Output ('PAGES '+$doc.ComputeStatistics(2))
    $doc.Close(0)
} finally {
    $word.Quit()
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null
}
