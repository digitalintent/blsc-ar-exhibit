; The Windows installer (Inno Setup 6). Build packaging/dist/app first, then:
;
;   ISCC /DAppVersion=1.2.3 packaging\windows\installer.iss
;
; Program files go in Program Files and are replaced by every update. Settings,
; calibration and logs live in C:\ProgramData\BIG Little AR Arcade, which
; neither an update nor uninstalling touches.

#define AppName "BIG Little AR Arcade"
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

[Setup]
; Never change AppId: it's how Windows knows an update from a new program.
AppId={{6C0B4E0E-5B5B-4B62-9C59-3D0B7F2B7A11}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=Digital Intent Learning Society
AppPublisherURL=https://github.com/digitalintent/blsc-ar-exhibit
DefaultDirName={autopf}\{#AppName}
DisableDirPage=yes
DisableProgramGroupPage=yes
DefaultGroupName={#AppName}
; Needed for Program Files and the firewall rule.
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir=..\dist
OutputBaseFilename=BIG-Little-AR-Arcade-Setup-{#AppVersion}
SetupIconFile=arcade.ico
UninstallDisplayIcon={app}\arcade.ico
WizardStyle=modern
Compression=lzma2
SolidCompression=yes

[Dirs]
; Any staff account may change the settings and write logs.
Name: "{commonappdata}\{#AppName}"; Permissions: users-modify

[InstallDelete]
; Start clean, so files a new version no longer has don't linger. Not the whole
; of {app}: Windows' own record of how to uninstall us is in there too.
Type: filesandordirs; Name: "{app}\runtime"
Type: filesandordirs; Name: "{app}\ops"
Type: filesandordirs; Name: "{app}\server"
Type: filesandordirs; Name: "{app}\game"
Type: filesandordirs; Name: "{app}\panel"
Type: filesandordirs; Name: "{app}\vision"
Type: filesandordirs; Name: "{app}\contract"

[Files]
Source: "..\dist\app\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion
Source: "start.cmd"; DestDir: "{app}"; Flags: ignoreversion
Source: "close.cmd"; DestDir: "{app}"; Flags: ignoreversion
Source: "find-cameras.cmd"; DestDir: "{app}"; Flags: ignoreversion
Source: "arcade.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{commondesktop}\{#AppName}"; Filename: "{app}\start.cmd"; IconFilename: "{app}\arcade.ico"; Flags: runminimized
Name: "{group}\{#AppName}"; Filename: "{app}\start.cmd"; IconFilename: "{app}\arcade.ico"; Flags: runminimized
Name: "{group}\Close {#AppName}"; Filename: "{app}\close.cmd"; IconFilename: "{app}\arcade.ico"; Flags: runminimized
Name: "{group}\Arcade settings"; Filename: "{sys}\notepad.exe"; Parameters: """{commonappdata}\{#AppName}\exhibit.env"""
Name: "{group}\Find cameras"; Filename: "{app}\find-cameras.cmd"

[Run]
; Let phones on the local network reach the panel, and nothing further away (SPEC.md S-5).
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""{#AppName}"""; Flags: runhidden
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""{#AppName}"" dir=in action=allow protocol=TCP program=""{app}\runtime\node.exe"" remoteip=localsubnet,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16 profile=any"; Flags: runhidden
Filename: "{app}\start.cmd"; Description: "Start {#AppName} now (connect the projector first)"; Flags: postinstall nowait skipifsilent unchecked runasoriginaluser runminimized

[UninstallDelete]
; Also remove files made since installing, such as Python's caches.
Type: filesandordirs; Name: "{app}\runtime"
Type: filesandordirs; Name: "{app}\ops"
Type: filesandordirs; Name: "{app}\server"
Type: filesandordirs; Name: "{app}\game"
Type: filesandordirs; Name: "{app}\panel"
Type: filesandordirs; Name: "{app}\vision"
Type: filesandordirs; Name: "{app}\contract"

[UninstallRun]
Filename: "{app}\close.cmd"; Flags: runhidden; RunOnceId: "Close"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""{#AppName}"""; Flags: runhidden; RunOnceId: "Firewall"

[Code]
var
  PasswordPage: TInputQueryWizardPage;
  CameraPage: TWizardPage;
  CameraBox: TNewComboBox;
  CameraNote: TNewStaticText;
  Updating: Boolean;

function SettingsFile: String;
begin
  Result := ExpandConstant('{commonappdata}\{#AppName}\exhibit.env');
end;

{ One camera a line, written by vision: its number, a tab and its name. }
function CameraListFile: String;
begin
  Result := ExpandConstant('{tmp}\cameras.txt');
end;

{ Fill the dropdown. The first choice is always to leave the camera as it is. }
procedure ListCameras;
var
  Lines: TArrayOfString;
  Code: Integer;
  I: Integer;
begin
  CameraBox.Items.Clear;
  if Updating then
    CameraBox.Items.Add('Keep the camera it uses now')
  else
    CameraBox.Items.Add('Decide later, in the control panel');
  DeleteFile(CameraListFile);
  { Python finds vision in the folder it runs in. }
  if Exec(ExpandConstant('{app}\runtime\python\python.exe'),
      '-m vision --save-camera-list "' + CameraListFile + '"',
      ExpandConstant('{app}\vision\src'), SW_HIDE, ewWaitUntilTerminated, Code)
    and (Code = 0) and LoadStringsFromFile(CameraListFile, Lines) then
    for I := 0 to GetArrayLength(Lines) - 1 do
      if Pos(#9, Lines[I]) > 0 then
        CameraBox.Items.Add(Copy(Lines[I], Pos(#9, Lines[I]) + 1, Length(Lines[I])));
  Log(Format('Cameras to choose from: %d', [CameraBox.Items.Count - 1]));

  if CameraBox.Items.Count = 1 then
    CameraNote.Caption := 'No cameras found. Plug the camera in and look again, or choose it later in the control panel, under Setup.'
  else
    CameraNote.Caption := 'You can change this later in the control panel, under Setup.';
  { On a new installation, make people choose: the first camera is often a webcam. }
  if Updating or (CameraBox.Items.Count = 1) then
    CameraBox.ItemIndex := 0
  else
    CameraBox.ItemIndex := -1;
end;

procedure LookAgain(Sender: TObject);
begin
  ListCameras;
end;

{ Shown after the files are installed, because vision is what finds the cameras. }
procedure CreateCameraPage;
var
  Again: TNewButton;
begin
  CameraPage := CreateCustomPage(wpInstalling, 'Camera', 'Choose the camera that watches the floor');
  CameraBox := TNewComboBox.Create(CameraPage);
  CameraBox.Parent := CameraPage.Surface;
  CameraBox.Style := csDropDownList;
  CameraBox.Width := CameraPage.SurfaceWidth;
  CameraNote := TNewStaticText.Create(CameraPage);
  CameraNote.Parent := CameraPage.Surface;
  CameraNote.Top := CameraBox.Top + CameraBox.Height + ScaleY(12);
  CameraNote.AutoSize := False;
  CameraNote.WordWrap := True;
  CameraNote.Width := CameraPage.SurfaceWidth;
  CameraNote.Height := ScaleY(48);
  Again := TNewButton.Create(CameraPage);
  Again.Parent := CameraPage.Surface;
  Again.Top := CameraNote.Top + CameraNote.Height;
  Again.Width := ScaleX(100);
  Again.Height := ScaleY(25);
  Again.Caption := 'Look again';
  Again.OnClick := @LookAgain;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = CameraPage.ID then
  begin
    { Everything is installed by now, so there is nothing to go back to. }
    WizardForm.BackButton.Visible := False;
    ListCameras;
  end;
end;

{ Save the choice as the same setting the control panel changes. }
function SaveCamera: Boolean;
var
  Code: Integer;
begin
  Result := Exec(ExpandConstant('{app}\runtime\node.exe'),
    ExpandConstant('"{app}\server\dist\choose-camera.mjs" "{commonappdata}\{#AppName}" "')
      + CameraListFile + '" ' + IntToStr(CameraBox.ItemIndex - 1),
    '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
end;

procedure InitializeWizard;
var
  Explanation: String;
begin
  Updating := FileExists(SettingsFile);
  CreateCameraPage;
  Explanation := 'Staff use this to log in to the control panel on their phones.';
  if Updating then
    Explanation := Explanation + ' Leave it empty to keep the current password.';
  PasswordPage := CreateInputQueryPage(wpWelcome, 'Staff password',
    'Choose the password for the control panel', Explanation);
  PasswordPage.Add('Staff password:', False);
  { /PASSWORD= is for the automated test, which has nobody to type it. }
  PasswordPage.Values[0] := ExpandConstant('{param:PASSWORD|}');
end;

{ The settings file puts the password in single quotes, and is plain ASCII. }
function PasswordProblem(Password: String): String;
var
  I: Integer;
begin
  Result := '';
  if (Password = '') and not FileExists(SettingsFile) then
    Result := 'Please choose a password.';
  for I := 1 to Length(Password) do
    if (Ord(Password[I]) < 32) or (Ord(Password[I]) > 126) or (Password[I] = '''') then
      Result := 'Please use only plain letters, numbers and symbols, without the '' character.';
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Problem: String;
begin
  Result := True;
  if CurPageID = PasswordPage.ID then
  begin
    Problem := PasswordProblem(PasswordPage.Values[0]);
    if Problem <> '' then
    begin
      SuppressibleMsgBox(Problem, mbError, MB_OK, IDOK);
      Result := False;
    end;
  end
  { The automated test has nobody to choose a camera. }
  else if (CurPageID = CameraPage.ID) and not WizardSilent then
  begin
    if CameraBox.ItemIndex < 0 then
    begin
      MsgBox('Please choose a camera from the list.', mbError, MB_OK);
      Result := False;
    end
    else if (CameraBox.ItemIndex > 0) and not SaveCamera then
      MsgBox('The camera couldn''t be saved. Choose it in the control panel instead, under Setup.', mbError, MB_OK);
  end;
end;

{ An update can't replace files that are in use, so close the arcade first. }
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Code: Integer;
begin
  Result := '';
  if FileExists(ExpandConstant('{app}\close.cmd')) then
    if not Exec(ExpandConstant('{app}\close.cmd'), '', '', SW_HIDE, ewWaitUntilTerminated, Code)
      or (Code <> 0) then
      Result := 'The arcade is running and didn''t close. Restart the computer, then try again.';
end;

{ Write the password into the settings, leaving everything else as it was. }
procedure SavePassword(Password: String);
var
  Lines: TArrayOfString;
  Source: String;
  I: Integer;
begin
  if FileExists(SettingsFile) then
  begin
    if Password = '' then Exit;
    Source := SettingsFile;
  end
  else
    Source := ExpandConstant('{app}\ops\exhibit.env.example');
  if not LoadStringsFromFile(Source, Lines) then
    RaiseException('Could not read ' + Source);
  for I := 0 to GetArrayLength(Lines) - 1 do
    if Pos('PANEL_PASSWORD=', Lines[I]) = 1 then
      Lines[I] := 'PANEL_PASSWORD=''' + Password + '''';
  if not SaveStringsToFile(SettingsFile, Lines, False) then
    RaiseException('Could not write ' + SettingsFile);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
    SavePassword(PasswordPage.Values[0]);
end;
