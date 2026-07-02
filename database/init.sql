-- ── EXTENSIONS ───────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── TABLES ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS users (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(100) NOT NULL,
  email       VARCHAR(100) UNIQUE NOT NULL,
  department  VARCHAR(50)  NOT NULL,
  role        VARCHAR(20)  NOT NULL DEFAULT 'employee',
  created_at  TIMESTAMPTZ  DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tickets (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title            VARCHAR(200) NOT NULL,
  description      TEXT,
  category         VARCHAR(20)  NOT NULL CHECK (category IN ('hardware','software','network','account','other')),
  priority         VARCHAR(10)  NOT NULL CHECK (priority IN ('low','medium','high','critical')),
  status           VARCHAR(20)  NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
  assigned_to      VARCHAR(100),
  resolution_notes TEXT,
  created_at       TIMESTAMPTZ  DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kb_articles (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title               VARCHAR(200) NOT NULL,
  category            VARCHAR(20)  NOT NULL,
  problem_description TEXT,
  solution_steps      JSONB,
  tags                TEXT[],
  created_at          TIMESTAMPTZ  DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversation_history (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id  UUID NOT NULL,
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  role        VARCHAR(20) NOT NULL,
  content     TEXT,
  tool_call_id VARCHAR(200),
  tool_name   VARCHAR(100),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_conv_session ON conversation_history(session_id, created_at);

CREATE TABLE IF NOT EXISTS system_status (
  service_name VARCHAR(50) PRIMARY KEY,
  status       VARCHAR(20) NOT NULL CHECK (status IN ('operational','degraded','outage')),
  message      TEXT,
  last_checked TIMESTAMPTZ DEFAULT NOW()
);

-- ── SEED: USERS (20) ──────────────────────────────────────────────
INSERT INTO users (name, email, department, role) VALUES
  ('John Smith',       'john.smith@techcorp.com',       'Engineering', 'employee'),
  ('Lisa Martinez',    'lisa.martinez@techcorp.com',    'Engineering', 'employee'),
  ('Chris Taylor',     'chris.taylor@techcorp.com',     'Engineering', 'employee'),
  ('Kevin Jackson',    'kevin.jackson@techcorp.com',    'Engineering', 'employee'),
  ('Daniel Robinson',  'daniel.robinson@techcorp.com',  'Engineering', 'employee'),
  ('Sarah Johnson',    'sarah.johnson@techcorp.com',    'HR',          'employee'),
  ('Anna Thompson',    'anna.thompson@techcorp.com',    'HR',          'employee'),
  ('Amanda Harris',    'amanda.harris@techcorp.com',    'HR',          'employee'),
  ('Emma Davis',       'emma.davis@techcorp.com',       'Finance',     'employee'),
  ('James Lee',        'james.lee@techcorp.com',        'Finance',     'employee'),
  ('Robert Garcia',    'robert.garcia@techcorp.com',    'Finance',     'employee'),
  ('Tom Wilson',       'tom.wilson@techcorp.com',       'Sales',       'employee'),
  ('Rachel Brown',     'rachel.brown@techcorp.com',     'Sales',       'employee'),
  ('Michelle Anderson','michelle.anderson@techcorp.com','Sales',       'employee'),
  ('Stephanie Lewis',  'stephanie.lewis@techcorp.com',  'Sales',       'employee'),
  ('Mike Chen',        'mike.chen@techcorp.com',        'IT',          'IT_admin'),
  ('David Kim',        'david.kim@techcorp.com',        'IT',          'IT_admin'),
  ('Jennifer White',   'jennifer.white@techcorp.com',   'IT',          'IT_admin'),
  ('Brian Clark',      'brian.clark@techcorp.com',      'IT',          'IT_admin'),
  ('Laura Walker',     'laura.walker@techcorp.com',     'IT',          'IT_admin')
ON CONFLICT (email) DO NOTHING;

-- ── SEED: TICKETS (30) ────────────────────────────────────────────
INSERT INTO tickets (user_id, title, description, category, priority, status, assigned_to, resolution_notes) VALUES

  -- OPEN (10)
  ((SELECT id FROM users WHERE email='john.smith@techcorp.com'),
   'VPN disconnects repeatedly',
   'VPN client drops connection every 5-10 minutes. Tried restarting client and PC but issue persists. Affects all work-from-home productivity.',
   'network','high','open', NULL, NULL),

  ((SELECT id FROM users WHERE email='lisa.martinez@techcorp.com'),
   'Outlook not loading emails',
   'Outlook shows loading screen and never finishes since this morning. Other Office apps (Word, Excel) work fine. Tried restarting.',
   'software','medium','open', NULL, NULL),

  ((SELECT id FROM users WHERE email='sarah.johnson@techcorp.com'),
   'Cannot access shared HR drive',
   'Getting "Access Denied" on \\server\HR_Documents. Was working last week. Other HR team members can access it.',
   'account','high','open', NULL, NULL),

  ((SELECT id FROM users WHERE email='tom.wilson@techcorp.com'),
   'Laptop running extremely slow',
   'Takes 10+ minutes to boot. CPU at 100% with no obvious cause in Task Manager. Started after last Windows Update.',
   'hardware','medium','open', NULL, NULL),

  ((SELECT id FROM users WHERE email='emma.davis@techcorp.com'),
   'Locked out of Finance reporting system',
   'Locked out after too many failed login attempts. Password reset via self-service portal is not sending the SMS code.',
   'account','high','open', NULL, NULL),

  ((SELECT id FROM users WHERE email='chris.taylor@techcorp.com'),
   'Floor 3 printer not visible in network',
   'Printer on floor 3 does not appear in my printer list. Colleagues on same floor can print normally.',
   'hardware','low','open', NULL, NULL),

  ((SELECT id FROM users WHERE email='rachel.brown@techcorp.com'),
   'WiFi keeps dropping every 20-30 minutes',
   'WiFi disconnects and reconnects intermittently. Issue is only on my laptop — phone and tablet on same network are fine.',
   'network','medium','open', NULL, NULL),

  ((SELECT id FROM users WHERE email='anna.thompson@techcorp.com'),
   'Excel crashes silently on large files',
   'Excel closes with no error message or dialog when opening files > 5MB. Happens consistently. Smaller files work fine.',
   'software','medium','open', NULL, NULL),

  ((SELECT id FROM users WHERE email='james.lee@techcorp.com'),
   'Monitor replacement request — dead pixels',
   'Current monitor has a cluster of dead pixels in top-right corner. Requesting hardware replacement for Finance workstation.',
   'hardware','low','open', NULL, NULL),

  ((SELECT id FROM users WHERE email='kevin.jackson@techcorp.com'),
   '2FA setup failing — QR scan error',
   'Trying to set up Google Authenticator for company systems. QR code scan consistently fails. Tried two different phones.',
   'account','medium','open', NULL, NULL),

  -- IN_PROGRESS (8)
  ((SELECT id FROM users WHERE email='daniel.robinson@techcorp.com'),
   'BSOD on startup — KERNEL_SECURITY_CHECK_FAILURE',
   'Blue screen with KERNEL_SECURITY_CHECK_FAILURE occurring 3-4 times daily. Collected minidump files.',
   'hardware','critical','in_progress','mike.chen@techcorp.com', NULL),

  ((SELECT id FROM users WHERE email='michelle.anderson@techcorp.com'),
   'Teams camera shows black screen in meetings',
   'Camera shows black screen in Teams only. Works correctly in Zoom and Windows Camera app.',
   'software','high','in_progress','jennifer.white@techcorp.com', NULL),

  ((SELECT id FROM users WHERE email='amanda.harris@techcorp.com'),
   'Cannot install Adobe Acrobat from approved list',
   'Getting "Administrator privileges required" when running installer from IT Portal approved software list.',
   'software','medium','in_progress','david.kim@techcorp.com', NULL),

  ((SELECT id FROM users WHERE email='stephanie.lewis@techcorp.com'),
   'VPN blocks Salesforce CRM access',
   'After VPN connects, cannot reach Salesforce. Issue is only when VPN is active — disconnecting VPN restores access.',
   'network','high','in_progress','brian.clark@techcorp.com', NULL),

  ((SELECT id FROM users WHERE email='robert.garcia@techcorp.com'),
   'OneDrive sync stuck at 99% for 2 days',
   'One specific file (Finance_Q2_Report.xlsx) has been stuck at 99% sync for 48 hours. Cannot delete or rename it.',
   'software','medium','in_progress','laura.walker@techcorp.com', NULL),

  ((SELECT id FROM users WHERE email='tom.wilson@techcorp.com'),
   'Laptop battery dying in under 2 hours',
   'Battery was lasting 8 hours, now dies in under 2 hours. Started after last Windows Update 3 days ago.',
   'hardware','medium','in_progress','mike.chen@techcorp.com', NULL),

  ((SELECT id FROM users WHERE email='lisa.martinez@techcorp.com'),
   'Home VPN authentication failed',
   'Working remotely — VPN shows "Authentication failed" despite using correct credentials. Worked fine last week.',
   'network','critical','in_progress','david.kim@techcorp.com', NULL),

  ((SELECT id FROM users WHERE email='chris.taylor@techcorp.com'),
   'New hire IT setup — starts Monday',
   'Setting up workstation for new Engineering hire starting Monday. Need email, VPN credentials, GitHub access, and software.',
   'other','high','in_progress','jennifer.white@techcorp.com', NULL),

  -- RESOLVED (8)
  ((SELECT id FROM users WHERE email='sarah.johnson@techcorp.com'),
   'HRIS password expired',
   'Could not log into HR Information System after password expired.',
   'account','medium','resolved','brian.clark@techcorp.com',
   'Password reset via Active Directory admin panel. User advised to enable 14-day password expiry notifications.'),

  ((SELECT id FROM users WHERE email='emma.davis@techcorp.com'),
   'Outlook calendar reminders stopped working',
   'Meeting reminders stopped appearing 2 weeks ago. Checked notification settings — all correct.',
   'software','low','resolved','laura.walker@techcorp.com',
   'Cleared corrupted reminder cache at %localappdata%\Microsoft\Outlook. Reminders working after Outlook restart.'),

  ((SELECT id FROM users WHERE email='kevin.jackson@techcorp.com'),
   'USB keyboard stops working after sleep',
   'Wired USB keyboard becomes unresponsive every time laptop wakes from sleep. Must replug to restore.',
   'hardware','low','resolved','mike.chen@techcorp.com',
   'Updated USB controller driver and disabled USB selective suspend in Power Options. Issue resolved.'),

  ((SELECT id FROM users WHERE email='rachel.brown@techcorp.com'),
   'Cannot open PDF attachments in Outlook',
   'PDF attachments show "Cannot find associated program" error when double-clicked from Outlook.',
   'software','medium','resolved','jennifer.white@techcorp.com',
   'Adobe Reader was missing default app association. Fixed via Settings > Default Apps > PDF reader.'),

  ((SELECT id FROM users WHERE email='anna.thompson@techcorp.com'),
   'Shared HR mailbox disappeared from Outlook',
   'Shared department mailbox HR@techcorp.com disappeared from Outlook sidebar after password reset.',
   'account','medium','resolved','david.kim@techcorp.com',
   'Re-granted shared mailbox permission via Exchange admin. Visible in Outlook after restart.'),

  ((SELECT id FROM users WHERE email='james.lee@techcorp.com'),
   'Wired ethernet speed at 5 Mbps instead of 1 Gbps',
   'Ethernet getting 5 Mbps on speed test. Expected 1 Gbps. WiFi on same port is also slow.',
   'network','medium','resolved','brian.clark@techcorp.com',
   'Faulty Cat5e cable replaced with Cat6. Full gigabit speed restored. Cable had internal break.'),

  ((SELECT id FROM users WHERE email='daniel.robinson@techcorp.com'),
   'GitHub Desktop authentication error on push',
   'Cannot push commits — getting "Authentication failed". Personal access token appears expired.',
   'account','low','resolved','laura.walker@techcorp.com',
   'GitHub PAT had expired. Generated new token with repo scope. Updated in Windows Credential Manager.'),

  ((SELECT id FROM users WHERE email='tom.wilson@techcorp.com'),
   'Logitech webcam not detected in Teams',
   'Webcam not showing in Teams device list. Shows in Device Manager with no errors.',
   'hardware','low','resolved','mike.chen@techcorp.com',
   'Reinstalled Logitech driver and updated Teams to 1.6.00.33062. Camera now recognized.'),

  -- CLOSED (4)
  ((SELECT id FROM users WHERE email='michelle.anderson@techcorp.com'),
   'Ergonomic mouse request for wrist strain',
   'Requesting ergonomic mouse due to repetitive strain from long work sessions.',
   'hardware','low','closed','jennifer.white@techcorp.com',
   'Logitech MX Vertical ordered and delivered. User confirmed receipt and comfort improvement.'),

  ((SELECT id FROM users WHERE email='amanda.harris@techcorp.com'),
   'VPN slow after floor relocation',
   'VPN speed dropped from 150 Mbps to 8 Mbps after moving to floor 4.',
   'network','medium','closed','david.kim@techcorp.com',
   'Network switch port on floor 4 was misconfigured to 10 Mbps. Reconfigured to auto-negotiate 1 Gbps.'),

  ((SELECT id FROM users WHERE email='stephanie.lewis@techcorp.com'),
   'Jira shows blank page on Chrome',
   'Jira loads fine on Firefox and Edge but shows blank white page on Chrome.',
   'software','low','closed','brian.clark@techcorp.com',
   'SalesNavigator Chrome extension was injecting conflicting JS. Disabled extension resolved Jira loading.'),

  ((SELECT id FROM users WHERE email='robert.garcia@techcorp.com'),
   'Finance floor printer out of toner',
   'HP LaserJet on Finance floor showing critically low toner alert.',
   'hardware','low','closed','laura.walker@techcorp.com',
   'Toner cartridge (HP CF258A) replaced from IT supply room stock. Printer fully operational.')

ON CONFLICT DO NOTHING;

-- ── SEED: KB ARTICLES (15) ────────────────────────────────────────
INSERT INTO kb_articles (title, category, problem_description, solution_steps, tags) VALUES

  ('VPN not connecting / disconnecting repeatedly', 'network',
   'VPN client disconnects or fails to connect. Common after Windows updates or network configuration changes.',
   '["1. Check VPN client version — update to latest from IT Portal if outdated",
     "2. Switch VPN protocol from UDP to TCP in client settings",
     "3. Set MTU to 1400: Start > Run > ncpa.cpl > adapter Properties > Configure > Advanced > MTU",
     "4. Flush DNS: open CMD as admin and run: ipconfig /flushdns",
     "5. Restart VPN service: Win+R > services.msc > find VPN service > Restart",
     "6. Try connecting from a mobile hotspot to rule out home network interference",
     "7. If still failing after all steps: collect VPN client logs and submit a ticket"]'::jsonb,
   ARRAY['vpn', 'network', 'connectivity', 'disconnect', 'tunnel']),

  ('Outlook not loading / stuck on splash screen', 'software',
   'Outlook fails to launch completely, gets stuck showing the loading/splash screen, or hangs on "Loading Profile".',
   '["1. End the process: Task Manager (Ctrl+Shift+Esc) > find OUTLOOK.EXE > End Task",
     "2. Launch in Safe Mode: hold Ctrl while clicking Outlook shortcut",
     "3. If Safe Mode works — disable add-ins: File > Options > Add-ins > Manage COM Add-ins",
     "4. Repair Office installation: Control Panel > Programs > Microsoft 365 > Change > Quick Repair",
     "5. Delete OST cache file: %localappdata%\\Microsoft\\Outlook > delete the .ost file (it rebuilds automatically)",
     "6. Test Exchange connection: File > Account Settings > Test Account Settings",
     "7. As last resort: remove and re-add your Outlook profile via Control Panel > Mail > Show Profiles"]'::jsonb,
   ARRAY['outlook', 'email', 'loading', 'splash screen', 'office 365', 'exchange']),

  ('Slow computer / high CPU or memory usage', 'hardware',
   'Computer is noticeably slow, unresponsive, or Task Manager shows sustained high CPU or RAM usage.',
   '["1. Open Task Manager (Ctrl+Shift+Esc) > identify processes with highest CPU or Memory usage",
     "2. End suspicious processes not related to your work (right-click > End Task)",
     "3. Disable startup bloat: Task Manager > Startup tab > disable non-essential items",
     "4. Run a quick malware scan: Windows Security > Virus & threat protection > Quick scan",
     "5. Install pending Windows Updates (can resolve driver-related CPU spikes)",
     "6. Free disk space: run Disk Cleanup (cleanmgr) and empty the Recycle Bin",
     "7. Check disk health: open CMD > wmic diskdrive get status (should show OK)",
     "8. If CPU stays above 90% with no visible cause — escalate to IT for malware investigation"]'::jsonb,
   ARRAY['slow', 'cpu', 'performance', 'memory', 'ram', 'task manager', 'lag']),

  ('Password reset procedure', 'account',
   'User is locked out or needs to reset an expired or forgotten account password.',
   '["1. First try self-service: visit https://password.techcorp.com and click Forgot Password",
     "2. Verify your identity via the registered mobile number or backup email on file",
     "3. If self-service is unavailable, call IT Helpdesk with your employee ID ready",
     "4. IT admin resets via Active Directory — you receive a temporary password by secure SMS",
     "5. Log in with temporary password — you will be forced to set a new permanent one immediately",
     "6. New password requirements: minimum 12 characters, 1 uppercase, 1 number, 1 special character",
     "7. After reset: update saved passwords in your browser, mobile apps, and any email clients"]'::jsonb,
   ARRAY['password', 'reset', 'locked out', 'account', 'active directory', 'login', 'forgot']),

  ('Printer not found or showing as offline', 'hardware',
   'A network printer does not appear in the Windows printer list or appears but shows as offline.',
   '["1. Verify printer is powered on and display shows Ready or Online status",
     "2. Check the printer network cable or confirm it is connected to WiFi",
     "3. Add the printer: Settings > Bluetooth & devices > Printers & scanners > Add device",
     "4. If printer appears but is offline: right-click it > See what''s printing > Printer menu > Use Printer Online",
     "5. Remove and re-add the printer: Settings > Printers > Remove device > Add device again",
     "6. Download correct driver from IT Portal: IT Resources > Printer Drivers > select your model",
     "7. Restart Print Spooler service: Win+R > services.msc > Print Spooler > Restart",
     "8. If it is a shared server printer, verify you have been granted print access — request via ticket"]'::jsonb,
   ARRAY['printer', 'offline', 'network printer', 'driver', 'print spooler', 'cannot print']),

  ('Software installation request process', 'software',
   'User needs to install new software, or an approved software installation is failing.',
   '["1. First check the approved software catalog: IT Portal > Software & Tools",
     "2. If the software is on the approved list: download from IT Portal and run the installer — no admin rights needed",
     "3. If approved installer gives Admin privileges error: submit a ticket with software name and exact version",
     "4. IT will remotely push the installation via SCCM/Intune within 4 business hours",
     "5. For software NOT on the approved list: fill out the Software Request form on IT Portal",
     "6. New software requests require your direct manager approval + IT Security review (2-3 business days)",
     "7. IMPORTANT: Never install unapproved software — it violates security policy and may trigger endpoint alerts"]'::jsonb,
   ARRAY['software', 'install', 'installation', 'admin rights', 'approved', 'sccm', 'intune']),

  ('Blue Screen of Death (BSOD) troubleshooting', 'hardware',
   'Windows displays a Blue Screen of Death (stop error) with an error code and the system restarts.',
   '["1. Note the exact error code shown (e.g. KERNEL_SECURITY_CHECK_FAILURE, MEMORY_MANAGEMENT)",
     "2. Windows auto-creates a memory dump — let it complete before doing anything else",
     "3. Check Event Viewer: Win+R > eventvwr > Windows Logs > System > filter for Critical events",
     "4. Test RAM: Start > mdsched.exe > Restart now and check for problems",
     "5. Repair system files: open CMD as admin > run: sfc /scannow",
     "6. Check Device Manager for yellow warning icons — outdated or corrupt drivers are a common BSOD cause",
     "7. If BSOD started after a Windows Update: Settings > Update > View history > Uninstall updates",
     "8. For recurring BSODs: send IT the minidump file from C:\\Windows\\Minidump via ticket attachment"]'::jsonb,
   ARRAY['bsod', 'blue screen', 'crash', 'stop error', 'kernel', 'memory dump', 'reboot']),

  ('WiFi connection dropping intermittently', 'network',
   'WiFi disconnects and reconnects randomly, affecting only one specific device.',
   '["1. Confirm the issue is device-specific: check if nearby colleagues on the same WiFi are affected",
     "2. Forget and reconnect: Settings > Network > WiFi > Manage known networks > Forget > reconnect",
     "3. Update the WiFi adapter driver: Device Manager > Network Adapters > right-click adapter > Update driver",
     "4. Disable WiFi power saving: Device Manager > Network Adapter > Properties > Power Management > uncheck Allow this device to turn off to save power",
     "5. Change DNS to Google: Network settings > Change adapter options > IPv4 > Use custom DNS: 8.8.8.8",
     "6. Try switching between the 2.4 GHz and 5 GHz bands (different SSIDs — ask IT which is which)",
     "7. If the issue persists across multiple networks, the WiFi adapter hardware may be failing — submit for hardware check"]'::jsonb,
   ARRAY['wifi', 'wireless', 'disconnect', 'network', 'dropping', 'intermittent', 'reconnect']),

  ('Access denied to shared network drive / folder', 'account',
   'User gets an Access Denied error when trying to open a network share they should have access to.',
   '["1. Confirm you are connected to VPN — required for all remote access to network drives",
     "2. Try accessing via UNC path directly: type \\\\server\\sharename in File Explorer address bar",
     "3. Verify with your manager that you are supposed to have access to this specific resource",
     "4. If access was recently lost: your AD group membership may have been reset — submit a ticket",
     "5. IT admin will check your security group membership and restore the correct access permissions",
     "6. After IT grants access: fully log out and log back in to refresh your group membership tokens",
     "7. To remap a drive letter: open CMD > net use Z: \\\\server\\sharename /persistent:yes"]'::jsonb,
   ARRAY['access denied', 'shared drive', 'network drive', 'permissions', 'active directory', 'file share', 'unc']),

  ('Two-factor authentication (2FA) setup guide', 'account',
   'Setting up two-factor authentication for the first time, or troubleshooting 2FA access issues.',
   '["1. Download Microsoft Authenticator (recommended) or Google Authenticator on your smartphone",
     "2. Go to account.techcorp.com > Security > Two-Factor Authentication > Set Up 2FA",
     "3. Choose Authenticator App option and scan the displayed QR code with your phone camera",
     "4. Enter the 6-digit rotating code from the app to confirm successful pairing",
     "5. Store your backup recovery codes securely — use a password manager (LastPass, 1Password)",
     "6. If QR scan fails: tap Cannot scan code in the app and enter the setup key manually",
     "7. Lost phone or access to authenticator: contact IT with your employee ID — requires manager approval for reset",
     "8. For hardware security key (YubiKey) setup: submit a request ticket — IT will register and deliver the key"]'::jsonb,
   ARRAY['2fa', 'mfa', 'authenticator', 'two factor', 'security', 'yubikey', 'google authenticator', 'microsoft authenticator']),

  ('Microsoft Teams audio and video issues', 'software',
   'Camera or microphone not working in Teams meetings, or audio quality is poor.',
   '["1. Check Windows device permissions: Settings > Privacy & security > Camera / Microphone > ensure Teams is allowed",
     "2. In Teams: click your profile picture > Settings > Devices > verify correct mic, speaker, and camera are selected",
     "3. Run the Teams audio test: Settings > Devices > Make a test call",
     "4. Fully restart Teams: right-click the Teams icon in system tray > Quit > reopen",
     "5. If camera shows black screen: check if Zoom, Google Meet, or another app is holding the camera lock",
     "6. Update Teams: click your profile > Check for updates (runs silently in background)",
     "7. For poor audio quality: use a wired USB headset instead of the laptop built-in mic during important calls",
     "8. If camera issue persists: uninstall camera driver in Device Manager and reinstall via Windows Update"]'::jsonb,
   ARRAY['teams', 'camera', 'microphone', 'audio', 'video', 'meeting', 'black screen', 'microsoft']),

  ('OneDrive sync errors and stuck uploads', 'software',
   'OneDrive files not syncing, showing error icons, or uploads stuck in progress indefinitely.',
   '["1. Check the OneDrive system tray icon — hover over it for specific error message details",
     "2. Pause and resume sync: right-click OneDrive icon > Pause syncing > 2 hours, then resume",
     "3. Check filename for invalid characters: OneDrive blocks # % & * : < > ? / \\ { } ~ in filenames",
     "4. Check file size: individual files must be under 250 GB",
     "5. Sign out and back in: OneDrive Settings > Account > Unlink this PC, then sign in again",
     "6. Full reset (last resort): Win+R > %localappdata%\\Microsoft\\OneDrive\\onedrive.exe /reset",
     "7. Check the IT status board at status.techcorp.com for any OneDrive service-wide issues",
     "8. For stuck files: move the file to a different OneDrive subfolder to force a sync retry"]'::jsonb,
   ARRAY['onedrive', 'sync', 'upload', 'cloud storage', 'microsoft', 'files', 'stuck']),

  ('Laptop battery draining too fast', 'hardware',
   'Laptop battery life has significantly decreased or battery drains rapidly under normal use.',
   '["1. Generate a battery report: open CMD > powercfg /batteryreport > open the created battery-report.html",
     "2. Check battery health in the report — if Design Capacity vs. Full Charge Capacity shows below 60%, request replacement",
     "3. Identify power-hungry apps: Task Manager > more details > CPU column > sort by highest usage on battery",
     "4. Switch to Balanced power plan: Settings > System > Power & sleep > Additional power settings",
     "5. Reduce screen brightness to 40-60% when on battery power",
     "6. Disable background apps: Settings > Privacy > Background apps > turn off non-essential apps",
     "7. Unplug external USB devices and close unused applications when working on battery",
     "8. If battery health is below 60%: submit a hardware ticket for battery replacement (covered under warranty)"]'::jsonb,
   ARRAY['battery', 'laptop', 'charging', 'power', 'drain', 'hardware', 'power plan']),

  ('Unable to connect to company VPN from home network', 'network',
   'VPN client shows authentication error or cannot establish a connection when working remotely from home.',
   '["1. Confirm your internet connection works without VPN (open a browser and visit any website)",
     "2. Double-check VPN credentials: use your Windows username (not email address) and current Windows password",
     "3. Check VPN client version: Help > About — compare with the latest version on IT Portal",
     "4. Temporarily disable any personal VPN or proxy software that may conflict",
     "5. Try switching VPN gateway: in the client, change from Automatic to a specific Manual gateway",
     "6. Test on a different network: connect your laptop to your mobile hotspot — if VPN works there, your home router may be blocking it",
     "7. Enable VPN passthrough in your home router settings (look for GRE or PPTP passthrough in router admin panel)",
     "8. For persistent failures: submit a ticket including your external IP address (visit whatismyip.com)"]'::jsonb,
   ARRAY['vpn', 'remote work', 'work from home', 'authentication failed', 'home network', 'gateway', 'passthrough']),

  ('New employee IT setup checklist', 'other',
   'Standard IT setup procedure and checklist for new employees joining TechCorp. For IT admins and new hires.',
   '["1. BEFORE START DATE — Manager submits IT Access Request form on IT Portal (minimum 3 business days advance)",
     "2. IT creates Active Directory account, company email, and VPN credentials automatically",
     "3. Hardware: laptop or desktop is imaged with standard OS and software, delivered to desk or shipped for remote workers",
     "4. Standard software pre-installed: Microsoft 365, Teams, Slack, Chrome, VPN client, CrowdStrike antivirus, LastPass",
     "5. Network access: employee added to department security groups as specified in the IT Access Request form",
     "6. First day: employee receives VPN credentials and temporary password via secure SMS on registered mobile",
     "7. First login: employee must change temporary password and enroll in 2FA (mandatory before accessing any systems)",
     "8. IT Orientation: 30-minute session covering IT policies, how to use the IT Portal, and how to submit tickets",
     "9. Manager confirms hardware and access are correct by end of day 1 — any gaps resolved via IT Portal ticket"]'::jsonb,
   ARRAY['new employee', 'onboarding', 'setup', 'IT checklist', 'account creation', 'hardware', 'orientation'])

ON CONFLICT DO NOTHING;

-- ── SEED: SYSTEM STATUS (8 services) ─────────────────────────────
INSERT INTO system_status (service_name, status, message, last_checked) VALUES
  ('Email',      'operational', NULL,                                                         NOW()),
  ('VPN',        'outage',      'Planned maintenance — VPN Gateway 2 offline until 18:00 today', NOW()),
  ('Slack',      'degraded',    'Message delivery delays of 2-5 minutes for some users — investigating', NOW()),
  ('GitHub',     'operational', NULL,                                                         NOW()),
  ('Jira',       'operational', NULL,                                                         NOW()),
  ('Zoom',       'operational', NULL,                                                         NOW()),
  ('SharePoint', 'degraded',    'File sync slower than normal — team is investigating',       NOW()),
  ('Teams',      'operational', NULL,                                                         NOW())
ON CONFLICT (service_name) DO UPDATE
  SET status       = EXCLUDED.status,
      message      = EXCLUDED.message,
      last_checked = NOW();
