param(
  [string]$Token,
  [string]$BaseUrl,
  [string]$Title,
  [string]$Message,
  [string]$YesText,
  [string]$NoText
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$form = New-Object System.Windows.Forms.Form
$form.Text = $Title
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.ShowInTaskbar = $true
$form.TopMost = $true
$form.RightToLeft = 'Yes'
$form.RightToLeftLayout = $true
$form.ClientSize = New-Object System.Drawing.Size(470, 260)
$form.BackColor = [System.Drawing.Color]::FromArgb(13, 21, 34)
$form.ForeColor = [System.Drawing.Color]::White
$form.Font = New-Object System.Drawing.Font('Segoe UI', 10, [System.Drawing.FontStyle]::Regular)

$accent = New-Object System.Windows.Forms.Panel
$accent.Dock = 'Top'
$accent.Height = 6
$accent.BackColor = [System.Drawing.Color]::FromArgb(233, 169, 40)
$form.Controls.Add($accent)

$warningIcon = New-Object System.Windows.Forms.Label
$warningIcon.Text = [char]0x26A0
$warningIcon.Font = New-Object System.Drawing.Font('Segoe UI', 30, [System.Drawing.FontStyle]::Bold)
$warningIcon.ForeColor = [System.Drawing.Color]::FromArgb(255, 193, 86)
$warningIcon.Location = New-Object System.Drawing.Point(20, 34)
$warningIcon.Size = New-Object System.Drawing.Size(62, 52)
$form.Controls.Add($warningIcon)

$messageLabel = New-Object System.Windows.Forms.Label
$messageLabel.Text = $Message
$messageLabel.Location = New-Object System.Drawing.Point(92, 30)
$messageLabel.Size = New-Object System.Drawing.Size(350, 110)
$messageLabel.Font = New-Object System.Drawing.Font('Segoe UI', 10)
$form.Controls.Add($messageLabel)

$noButton = New-Object System.Windows.Forms.Button
$noButton.Text = $NoText
$noButton.DialogResult = 'Cancel'
$noButton.Size = New-Object System.Drawing.Size(150, 42)
$noButton.Location = New-Object System.Drawing.Point(300, 190)
$noButton.FlatStyle = 'Flat'
$noButton.BackColor = [System.Drawing.Color]::FromArgb(30, 43, 63)
$noButton.ForeColor = [System.Drawing.Color]::White
$noButton.FlatAppearance.BorderSize = 0
$form.Controls.Add($noButton)

$yesButton = New-Object System.Windows.Forms.Button
$yesButton.Text = $YesText
$yesButton.Size = New-Object System.Drawing.Size(180, 42)
$yesButton.Location = New-Object System.Drawing.Point(105, 190)
$yesButton.FlatStyle = 'Flat'
$yesButton.BackColor = [System.Drawing.Color]::FromArgb(190, 54, 66)
$yesButton.ForeColor = [System.Drawing.Color]::White
$yesButton.FlatAppearance.BorderSize = 0
$yesButton.Add_Click({
    try {
      $safeToken = [Uri]::EscapeDataString($Token)
      $url = "$BaseUrl/api/shutdown-confirm?token=$safeToken"
      $null = Invoke-WebRequest -UseBasicParsing -Uri $url -Method POST -TimeoutSec 10
    } catch {
    }
    $form.DialogResult = 'OK'
    $form.Close()
  })
$form.Controls.Add($yesButton)

$form.CancelButton = $noButton
[void]$form.ShowDialog()
