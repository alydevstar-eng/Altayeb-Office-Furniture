Option Explicit

Dim shell, args, nodePath, serverPath, logPath, command
Set shell = CreateObject("WScript.Shell")
Set args = WScript.Arguments

If args.Count < 2 Then WScript.Quit 2

nodePath = args(0)
serverPath = args(1)
logPath = ""
If args.Count >= 3 Then logPath = args(2)

' Run the local Node.js control server without a console window.
If Len(logPath) = 0 Then
    command = Chr(34) & nodePath & Chr(34) & " " & Chr(34) & serverPath & Chr(34)
Else
    ' cmd /s /c preserves the nested quotes in the node and server paths.
    command = "cmd.exe /d /s /c " & Chr(34) & Chr(34) & nodePath & Chr(34) & " " & Chr(34) & serverPath & Chr(34) & " >> " & Chr(34) & logPath & Chr(34) & " 2>&1" & Chr(34)
End If

shell.Run command, 0, False
