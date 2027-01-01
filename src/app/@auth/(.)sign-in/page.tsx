import SignInModal from '@/app/sign-in/SignInModal';

// Prerendered, this is stuck on 404 after the whole site is revalidated, which
// deleting an account does. Sign-in links then load a full page, not the popup.
export const dynamic = 'force-dynamic';

export default function SignInOverlay() { return <SignInModal intercepted />; }
