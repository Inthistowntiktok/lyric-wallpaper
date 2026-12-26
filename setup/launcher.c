/* LyricWallpaper.exe: runs app.py inside this process, so Windows sees this program and its icon.
   It lives in venv\Scripts. pyvenv.cfg, one folder up, says where Python itself is. */
#include <windows.h>
#include <wchar.h>
#include <stdio.h>
#include <string.h>

typedef int (*PyMain)(int, wchar_t **);
static wchar_t self[2048], scripts[2048], venv[2048], app[2048], home[2048];

static void up(wchar_t *p) { wchar_t *s = wcsrchr(p, L'\\'); if (s) *s = 0; }

static int read_home(void) {
    wchar_t cfg[2100]; char line[4096]; int ok = 0;
    _snwprintf(cfg, 2099, L"%ls\\pyvenv.cfg", venv); cfg[2099] = 0;
    FILE *f = _wfopen(cfg, L"rb");
    if (!f) return 0;
    while (!ok && fgets(line, sizeof line, f)) {
        char *v = line;
        if (strncmp(v, "home", 4)) continue;
        v += 4; while (*v == ' ') v++;
        if (*v++ != '=') continue;
        while (*v == ' ') v++;
        v[strcspn(v, "\r\n")] = 0;
        ok = MultiByteToWideChar(CP_UTF8, 0, v, -1, home, 2048) > 1;
    }
    fclose(f);
    return ok;
}

static PyMain find_python(void) {
    wchar_t p[2300]; WIN32_FIND_DATAW d;
    _snwprintf(p, 2299, L"%ls\\python3??.dll", home); p[2299] = 0;
    HANDLE h = FindFirstFileW(p, &d);
    if (h == INVALID_HANDLE_VALUE) return NULL;
    PyMain found = NULL;
    do {
        if (wcslen(d.cFileName) != 13) continue;            /* python312.dll, not python3.dll */
        _snwprintf(p, 2299, L"%ls\\%ls", home, d.cFileName); p[2299] = 0;
        HMODULE m = LoadLibraryExW(p, NULL, LOAD_WITH_ALTERED_SEARCH_PATH);
        if (m) found = (PyMain)(void *)GetProcAddress(m, "Py_Main");
    } while (!found && FindNextFileW(h, &d));
    FindClose(h);
    return found;
}

int WINAPI wWinMain(HINSTANCE a, HINSTANCE b, LPWSTR c, int show) {
    DWORD n = GetModuleFileNameW(NULL, self, 2048);
    if (!n || n >= 2000) return 1;
    wcscpy(scripts, self); up(scripts);
    wcscpy(venv, scripts); up(venv);
    wcscpy(app, venv); up(app); wcscat(app, L"\\app.py");
    ULONGLONG began = GetTickCount64();
    PyMain run = read_home() ? find_python() : NULL;
    if (run) {
        wchar_t *args[] = {self, app, NULL};
        int code = run(2, args);
        if (code == 0 || GetTickCount64() - began > 10000) return code;
    }
    /* backup: ordinary Python */
    wchar_t cmd[4300]; STARTUPINFOW si; memset(&si, 0, sizeof si); si.cb = sizeof si; PROCESS_INFORMATION pi;
    _snwprintf(cmd, 4299, L"\"%ls\\pythonw.exe\" \"%ls\"", scripts, app); cmd[4299] = 0;
    if (CreateProcessW(NULL, cmd, NULL, NULL, FALSE, 0, NULL, NULL, &si, &pi)) return 0;
    MessageBoxW(NULL, L"Lyric Wallpaper could not start. Run the setup again to repair it.", L"Lyric Wallpaper", MB_ICONERROR);
    return 1;
}
