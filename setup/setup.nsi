Unicode true
Target amd64-unicode
SetCompressor lzma
ManifestDPIAware true
!include MUI2.nsh
!include LogicLib.nsh
!include WinMessages.nsh
!define NAME "Lyric Wallpaper"
!define VERSION "1.17"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\LyricWallpaper"
; a complete, self-contained Python (python-build-standalone). It stays inside the app's folder.
!define PYTHON_URL "https://github.com/astral-sh/python-build-standalone/releases/download/20261215/cpython-3.12.16%2B20261215-x86_64-pc-windows-msvc-install_only_stripped.tar.gz"
!define PYTHON_HASH "51ce1061f62891598a63d3adefd55d4e6381ac82f2d2dbc7fe352511789831da"
Name "${NAME}"
OutFile "${OUT}"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\LyricWallpaper"
VIProductVersion "${VERSION}.0.0"
VIAddVersionKey ProductName "${NAME}"
VIAddVersionKey FileDescription "${NAME} Setup"
VIAddVersionKey FileVersion "${VERSION}.0.0"
VIAddVersionKey ProductVersion "${VERSION}"
VIAddVersionKey CompanyName "Lyric Wallpaper (open source)"
VIAddVersionKey LegalCopyright "MIT License. Third-party credits: see LICENSES.txt"
!define MUI_ICON "setup.ico"
!define MUI_UNICON "setup.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install ${NAME}"
!define MUI_WELCOMEPAGE_TEXT "Play your own songs with animated lyrics over planets, a black hole and more.$\r$\n$\r$\n- You need about 10 GB free and an internet connection.$\r$\n- It downloads about 5 GB with an NVIDIA graphics card, or about 2 GB without one, so it can take a while.$\r$\n$\r$\nThe downloads come from GitHub, PyPI, Hugging Face and, for NVIDIA cards, NVIDIA's own packages under NVIDIA's license.$\r$\n$\r$\nOnly use music you have the right to use."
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
ShowInstDetails show

Function OpenApp
  ExecShell "" "$SMPROGRAMS\${NAME}.lnk"
FunctionEnd
Function DesktopLink
  CopyFiles /SILENT "$SMPROGRAMS\${NAME}.lnk" "$DESKTOP"
FunctionEnd
Function Failed
  DetailPrint "The install did not finish."
  MessageBox MB_ICONEXCLAMATION|MB_OK "The install did not finish. The reason is in the list behind this message.$\r$\n$\r$\nCheck your internet and free space, then run this again. It picks up where it left off." /SD IDOK
  SetErrorLevel 1
  Abort
FunctionEnd

Section
  ; the program file is locked while the app is open
  ${If} ${FileExists} "$INSTDIR\venv\Scripts\LyricWallpaper.exe"
    ClearErrors
    FileOpen $1 "$INSTDIR\venv\Scripts\LyricWallpaper.exe" a
    ${If} ${Errors}
      DetailPrint "${NAME} is open. Close it, then run this again."
      Call Failed
    ${EndIf}
    FileClose $1
  ${EndIf}
  ; a moving bar, because the downloads have no fixed length
  FindWindow $1 "#32770" "" $HWNDPARENT
  GetDlgItem $1 $1 1004
  System::Call 'user32::SetWindowLongPtr(p r1, i -16, p 0x50000008)'
  SendMessage $1 0x40A 1 40

  InitPluginsDir
  SetOutPath $INSTDIR
  SetDetailsPrint none
  File "../src/app.py" "../src/live.py" "../src/hear.py" "../src/app.js" "../src/index.html" "../src/worlds.js" "../LICENSES.txt" "../LICENSE"
  SetOutPath $PLUGINSDIR
  File "build/install.py" "build/pictures.txt" "build/LyricWallpaper.exe" "build/proxy_tools-0.1.0-py3-none-any.whl"
  SetDetailsPrint both

  ${IfNot} ${FileExists} "$INSTDIR\python\python.exe"
    DetailPrint "Getting Python (22 MB)"
    ${IfNot} ${FileExists} "$SYSDIR\curl.exe"
      DetailPrint "This needs a newer Windows 10. Run Windows Update first."
      Call Failed
    ${EndIf}
    nsExec::ExecToLog '"$SYSDIR\curl.exe" -fsSL --retry 4 -o "$PLUGINSDIR\python.tar.gz" "${PYTHON_URL}"'
    Pop $0
    ${If} $0 == 0
      nsExec::ExecToLog '"$SYSDIR\tar.exe" -xf "$PLUGINSDIR\python.tar.gz" -C "$INSTDIR"'
      Pop $0
    ${EndIf}
    ${If} $0 != 0
      RMDir /r "$INSTDIR\python"
      DetailPrint "Python could not be downloaded."
      Call Failed
    ${EndIf}
  ${EndIf}
  nsExec::ExecToLog '"$INSTDIR\python\python.exe" -I -u "$PLUGINSDIR\install.py" "$INSTDIR" "$PLUGINSDIR\python.tar.gz" ${PYTHON_HASH}'
  Pop $0
  ${If} $0 != 0
    Call Failed
  ${EndIf}

  SetOutPath $INSTDIR
  CreateShortcut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\venv\Scripts\LyricWallpaper.exe" "" "$INSTDIR\venv\Scripts\LyricWallpaper.exe" 0 SW_SHOWNORMAL "" "Animated lyrics from your own songs"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${KEY}" DisplayName "${NAME}"
  WriteRegStr HKCU "${KEY}" DisplayVersion "${VERSION}"
  WriteRegStr HKCU "${KEY}" DisplayIcon "$INSTDIR\venv\Scripts\LyricWallpaper.exe"
  WriteRegStr HKCU "${KEY}" URLInfoAbout "https://lyric-wallpaper.netlify.app"
  WriteRegStr HKCU "${KEY}" UninstallString '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${KEY}" NoModify 1
  WriteRegDWORD HKCU "${KEY}" NoRepair 1
  SendMessage $1 0x40A 0 0
  System::Call 'user32::SetWindowLongPtr(p r1, i -16, p 0x50000000)'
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
