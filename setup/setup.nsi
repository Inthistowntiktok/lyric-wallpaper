Unicode true
Target amd64-unicode
SetCompressor lzma
!include MUI2.nsh
!include LogicLib.nsh
!define NAME "Lyric Wallpaper"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\LyricWallpaper"
!ifndef INSTALLCMD
  !define INSTALLCMD '"$WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\install.ps1" -FromSetup'
!endif
Name "${NAME}"
OutFile "${OUT}"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\LyricWallpaper"
VIProductVersion "1.11.0.0"
VIAddVersionKey ProductName "${NAME}"
VIAddVersionKey FileDescription "${NAME} Setup"
VIAddVersionKey FileVersion "1.11.0.0"
VIAddVersionKey LegalCopyright "Third-party credits: see LICENSES.txt"
!define MUI_ICON "setup.ico"
!define MUI_UNICON "setup.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install ${NAME}"
!define MUI_WELCOMEPAGE_TEXT "Play songs with animated lyrics over planets and a black hole.$\r$\n$\r$\nBefore you start:$\r$\n$\r$\n- Close ${NAME} if it is open.$\r$\n- You need about 10 GB free and an internet connection.$\r$\n- It downloads about 5 GB with an NVIDIA graphics card, or about 2 GB without one. Songs take longer to get ready without one.$\r$\n$\r$\nThe downloads come from Python, PyPI, Hugging Face and, for NVIDIA cards, NVIDIA's own packages under NVIDIA's license. Only use music you have the right to use.$\r$\n$\r$\nA second window shows the downloads. Leave it open until it closes by itself."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "${NAME} is ready"
!define MUI_FINISHPAGE_TEXT "You can also find it by pressing the Windows key and typing ${NAME}."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Open ${NAME}"
!define MUI_FINISHPAGE_RUN_FUNCTION OpenApp
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Add a desktop shortcut"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION DesktopLink
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE English

Function OpenApp
  ExecShell "" "$SMPROGRAMS\${NAME}.lnk"
FunctionEnd
Function DesktopLink
  CopyFiles /SILENT "$SMPROGRAMS\${NAME}.lnk" "$DESKTOP"
FunctionEnd

Section
  InitPluginsDir
  File "/oname=$PLUGINSDIR\install.ps1" "install.ps1"
  SetOutPath "$PLUGINSDIR\worlds"
  File "../src/worlds/*.*"
  SetOutPath $PLUGINSDIR
  File "/oname=$PLUGINSDIR\LyricWallpaper.exe" "LyricWallpaper.exe"
  DetailPrint "Downloading and installing. Progress is in the other window."
  ClearErrors
  ExecWait '${INSTALLCMD}' $0
  ${If} ${Errors}
  ${OrIf} $0 <> 0
  ${OrIfNot} ${FileExists} "$INSTDIR\venv\Scripts\pythonw.exe"
    DetailPrint "The install did not finish."
    MessageBox MB_ICONEXCLAMATION|MB_OK "The install did not finish. Run this setup again to pick up where it left off." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
  SetOutPath $INSTDIR
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${KEY}" DisplayName "${NAME}"
  WriteRegStr HKCU "${KEY}" DisplayVersion "1.11"
  WriteRegStr HKCU "${KEY}" DisplayIcon "$INSTDIR\venv\Scripts\LyricWallpaper.exe"
  WriteRegStr HKCU "${KEY}" UninstallString '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${KEY}" NoModify 1
  WriteRegDWORD HKCU "${KEY}" NoRepair 1
SectionEnd

Section Uninstall
  ; fixed paths only, so nothing else can be removed
  Delete "$SMPROGRAMS\${NAME}.lnk"
  Delete "$DESKTOP\${NAME}.lnk"
  RMDir /r "$LOCALAPPDATA\Programs\LyricWallpaper"
  RMDir /r "$LOCALAPPDATA\LyricWallpaper"
  MessageBox MB_YESNO "Also delete the speech model (up to 3 GB)? Choose No if another app on this PC uses Whisper." /SD IDNO IDNO keep
    RMDir /r "$PROFILE\.cache\huggingface\hub\models--Systran--faster-whisper-large-v3"
    RMDir /r "$PROFILE\.cache\huggingface\hub\models--mobiuslabsgmbh--faster-whisper-large-v3-turbo"
  keep:
  DeleteRegKey HKCU "${KEY}"
  DetailPrint "Your lyric files in Music\${NAME} were kept."
SectionEnd
