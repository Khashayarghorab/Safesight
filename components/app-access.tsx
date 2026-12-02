import Link from 'next/link';
import { site } from '@/lib/site';
import { Eyebrow } from './shared';
import styles from './app-access.module.css';

export default function AppAccess() {
  return <section id="app" className={`container ${styles.section}`} aria-labelledby="app-heading">
    <div className={styles.copy}>
      <Eyebrow>SafeSight app</Eyebrow>
      <h2 id="app-heading">Your SafeSight<br /><span className="text-muted">workspace.</span></h2>
      <p className={styles.description}>Review site issues and track them to closure.</p>
      <div className={styles.actions}>
        <a className="button" href={site.appUrl}>Open app</a>
        <Link className="text-link" href="/contact/#inquiry">Ask about access</Link>
      </div>
      <p className={styles.note}>Account required. Already have access? Sign in with your SafeSight account.</p>
    </div>
    <figure className={styles.preview}>
      <a href={site.appUrl} aria-label="Open the SafeSight app sign-in page">
        <img src="/images/safesight-app-sign-in.jpg" alt="SafeSight app sign-in screen with email and password fields" width="1280" height="720" loading="lazy" />
      </a>
      <figcaption><span>SafeSight web app</span><span>Sign-in screen</span></figcaption>
    </figure>
  </section>;
}
