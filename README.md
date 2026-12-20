# MyPasswords - VaultX Manager

VaultX is a password and card management application built using **Next.js**, **Clerk authentication**, and **Tailwind CSS**. This app allows users to securely store and manage their passwords and card details.

## 🚀 Features
- **User Authentication** (Clerk)
- **Add, View, and Manage Cards & Passwords**
- **Responsive UI** with Tailwind CSS
- **Secure Storage**
- **Modern UI with Dark & Light Mode Support**

## 📦 Tech Stack
- **Frontend**: Next.js, React, Tailwind CSS
- **Authentication**: Clerk
- **State Management**: React Context / useState
- **Database**: Clerk Private Metadata

## Changing your master password

Sign in to the account that owns your vault, then unlock it with your current master password. If your vault is already open, keep it open. Choose **Change master password**, enter the new password twice, and select **Save new master password**. Wait for confirmation, then verify the new password in a second tab before closing the original.

VaultX derives a new key in your browser with a fresh salt and saves both encrypted collections together. This leaves your Clerk sign-in unchanged. Keep both passwords until you have verified the change, especially if your connection drops during a save.

## Recovering a forgotten master password

1. While unlocked, choose **Set up recovery key**. Save the whole key in a secure location outside VaultX, confirm your current master password and select **Activate recovery key**.
2. If you forget your password, sign in to the same account and select **Forgot master password?** below **Unlock**. Enter the saved key and a new password twice, then select **Reset master password**.
3. Verify your entries in a second tab. Set up a fresh recovery key after every change or reset. Replacing a recovery key also retires the previous one.

The browser uses Web Crypto AES-KW to wrap the vault encryption key. Clerk stores the wrapped key alongside the encrypted entries. The recovery key and master password stay in your browser during the process. Treat the recovery key like a master password. Anyone who has it and access to your account can reset the vault password.

If you have no active recovery key, use **Change master password** in an unlocked session. If every session is locked, Google or email sign-in alone cannot restore encrypted entries. The recovery screen does not erase or replace a locked vault.

## Importing separate older records

If you have a matching private metadata export from an earlier VaultX installation, open `/?vault=import` while signed in. This option only works when the export still contains both independent legacy arrays and the encrypted snapshot matches the original vault. It cannot decrypt a locked vault.

Paste the full JSON into **Private metadata** on a trusted device. Check the counts, clear your clipboard and clipboard history, and choose a new master password. Only the freshly encrypted collections, new salt and source revision are sent to the save action. Keep the source until you verify your entries.

After import the recovered vault opens by default. Select **Original vault** to return to the old encrypted snapshot. Each vault has a separate master password and recovery key. Set up a recovery key for the recovered vault after unlocking it.

## 🛠 Installation & Setup

### 1️⃣ Install Dependencies
```bash
npm install
```

### 2️⃣ Set Up Environment Variables
Create a `.env.local` file and add the required Clerk API keys:
```
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
CLERK_SECRET_KEY=your_clerk_secret_key
```

### 3️⃣ Run the Development Server
```bash
npm run dev
```

Visit **http://localhost:3000** to see the app in action.

## Testing

Run `npm test` for vault regression tests. They use a simulated Clerk account with sample data and real Web Crypto operations. Run `npm run lint` and `npm run build` to check lint, types and the production build.

## 🚀 Deployment
You can deploy this app on **Vercel** or **Netlify**.

### Deploy to Vercel:
```bash
npm install -g vercel
vercel
```
Follow the CLI instructions to complete deployment.

## 🔒 Security Notes
- Ensure that sensitive data is securely stored using Clerk's private metadata.
- Avoid storing raw passwords in plaintext.

## 📝 License
This project is licensed under the **MIT License**.




