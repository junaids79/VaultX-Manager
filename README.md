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

Sign in to the account that owns your vault, then unlock it with your current master password. If your vault is already open, keep it open. Choose **Change master password**, enter the new password twice, and select **Save new master password**. Wait for confirmation, then lock the vault and check that you can unlock it with the new password.

VaultX derives a new key in your browser with a fresh salt and saves both encrypted collections together. This leaves your Clerk sign-in unchanged. An existing locked vault requires the current master password. Keep both passwords until you have verified the change, especially if your connection drops during a save.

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




