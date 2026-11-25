import express from "express";

const router = express.Router();

router.get("/", (_req, res) => {
  res.type("html").send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>TakoStreak Privacy Policy</title>
  <style>
    :root { color-scheme: light dark; }
    body { font: 1rem/1.65 system-ui, sans-serif; margin: 0 auto; max-width: 42rem; padding: 2rem 1.25rem; }
    h1, h2 { line-height: 1.2; }
    h2 { font-size: 1.25rem; margin-top: 2rem; }
  </style>
</head>
<body>
<main>
  <h1>TakoStreak Privacy Policy</h1>
  <p>This policy describes how the TakoStreak iPhone app and website handle your data.</p>

  <h2>Account and habit data</h2>
  <p>TakoStreak stores your display name, email address when provided, account identifier, and time zone. If you use a password, the server stores a password hash. If you sign in with Apple or Google, TakoStreak uses your sign-in identifier and any name or email the provider shares to create or access your account. TakoStreak may store an Apple token so it can revoke the authorization when you delete your account.</p>
  <p>The service stores your habits, schedules, reminder times, check-ins, notes, and Tako customizations. TakoStreak uses this data to sync your habits across devices, calculate streaks and progress, and send the reminders you enable.</p>

  <h2>Data on your device</h2>
  <p>The iPhone app keeps your session in the Keychain and caches habits and pending check-ins on the device. Its widgets and Siri shortcuts use the same local data. The web app stores your session and preferences in your browser. On iPhone, reminders are scheduled on the device. If you enable browser reminders, TakoStreak stores the browser's subscription and sends encrypted notifications through the browser's push service.</p>

  <h2>Sharing with friends</h2>
  <p>Your display name is visible to people who sign in and open one of your friend invite links and to friends you add. A shared streak shows both participants the habit, their shared progress, each other's completion status, and their Takos. Check-in notes remain visible in your own account.</p>

  <h2>Your choices</h2>
  <p>Archiving a habit keeps its history. Deleting a habit removes its history from your account. In Settings, you can update your account information, export your data, or delete your account. Account deletion removes your account and its habits, check-ins, notes, and friend connections from the live service. Exported copies and habits friends keep in their own accounts remain with them. You can turn off reminders in your device or browser settings.</p>
  <p>For privacy questions or help with your account, use the support contact on TakoStreak's App Store page.</p>
</main>
</body>
</html>`);
});

export default router;
