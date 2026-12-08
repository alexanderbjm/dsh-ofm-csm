; OFM Extras for DeepSeek Harness web: Inno Setup 6 script. Build: ISCC.exe setup.iss -> dist\OFM-Extras-Setup.exe
#define AppVersion "2.0.0"

[Setup]
AppId={{6E2B7C4A-3F1D-4B8E-9C55-0F4D2A7E1B93}
AppName=OFM Extras for DeepSeek Harness
AppVersion={#AppVersion}
AppPublisher=OFM Extras
DefaultDirName={localappdata}\OFM Extras
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=dist
OutputBaseFilename=OFM-Extras-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName=OFM Extras for DeepSeek Harness
InfoBeforeFile=payload\README.txt

[Types]
Name: "full"; Description: "Everything (recommended)"
Name: "custom"; Description: "Choose components"; Flags: iscustom

[Components]
Name: "plugin"; Description: "ofm-extras plugin: auto-switch, free-lane auto-unlock, /ofm status | usage | test | combos | unlock"; Types: full
Name: "ofmpatch"; Description: "OFM patch: live ready labels in the model picker, combos skip models that are out, Kilo key"; Types: full
Name: "combos"; Description: "Ranked model combos (recommended, long-context, vision, fast)"; Types: full
Name: "bun"; Description: "Install Bun if it is missing (downloads from bun.sh)"; Types: full

[InstallDelete]
; the plugin folder was called dst-ofm up to 1.1
Type: filesandordirs; Name: "{app}\dst-ofm"

[Files]
Source: "payload\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Run]
Filename: "{win}\notepad.exe"; Parameters: """{app}\install.log"""; Description: "View what was changed"; Flags: postinstall nowait skipifsilent

[UninstallRun]
Filename: "{cmd}"; Parameters: "/c node ""{app}\install.mjs"" --uninstall --components=@""{app}\components.txt"" --log=""{tmp}\ofmx-uninstall.log"""; Flags: runhidden waituntilterminated; RunOnceId: "OfmxUninstall"

[UninstallDelete]
Type: files; Name: "{app}\components.txt"
Type: files; Name: "{app}\install.log"

[Code]
function NodeAvailable: Boolean;
var Code: Integer;
begin
  Result := Exec(ExpandConstant('{cmd}'), '/c node --version', '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
end;

function InitializeSetup: Boolean;
begin
  Result := NodeAvailable;
  if not Result then
    SuppressibleMsgBox('Node.js was not found. DeepSeek Harness needs Node.js: install DeepSeek Harness (and Node.js) first, then run this setup again.', mbCriticalError, MB_OK, IDOK);
end;

function SelectedComponents: String;
begin
  Result := '';
  if WizardIsComponentSelected('plugin') then Result := Result + 'ofm-extras,';
  if WizardIsComponentSelected('ofmpatch') then Result := Result + 'ofm-patch,';
  if WizardIsComponentSelected('combos') then Result := Result + 'combos,';
  if WizardIsComponentSelected('bun') then Result := Result + 'bun,';
  if Result <> '' then SetLength(Result, Length(Result) - 1);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var Code: Integer; Params: String;
begin
  if CurStep <> ssPostInstall then Exit;
  SaveStringToFile(ExpandConstant('{app}\components.txt'), SelectedComponents, False);
  if SelectedComponents = '' then Exit;
  WizardForm.StatusLabel.Caption := 'Applying changes to DeepSeek Harness...';
  Params := '/c node "' + ExpandConstant('{app}\install.mjs') + '" --components=' + SelectedComponents + ' --log="' + ExpandConstant('{app}\install.log') + '"';
  if not Exec(ExpandConstant('{cmd}'), Params, '', SW_HIDE, ewWaitUntilTerminated, Code) then
    SuppressibleMsgBox('Could not start the installer step (node).', mbError, MB_OK, IDOK)
  else if Code <> 0 then
    SuppressibleMsgBox('Some parts could not be applied and were left unchanged. See the log on the next page.', mbInformation, MB_OK, IDOK);
end;
