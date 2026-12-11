import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "About, pricing, terms and privacy | BlindStats",
  description: "BlindStats research preview, membership pricing, terms of use, privacy, cancellation and support.",
};

const sectionStyle = "rounded-2xl border border-black/10 p-6 dark:border-white/15";
const linkStyle = "font-medium underline underline-offset-4";

// Public, static information. No account, Study, billing or session lookup.
export default function PoliciesPage() {
  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-6 py-12">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-medium text-black/60 dark:text-white/60">blindstats</span>
          <Link className={`text-sm ${linkStyle}`} href="/login">Sign in or create an account</Link>
        </div>
        <h1 className="mt-6 text-3xl font-semibold">About BlindStats</h1>
        <p className="mt-3 text-sm leading-relaxed">BlindStats is open-source research software developed and operated by Mightymetrika LLC. The hosted service supports auditable analyst blinding, analysis locking, authorized unblinding, governed research-file delivery, random assignment, allocation concealment and synthetic data collection.</p>
        <p className="mt-3 text-sm text-black/60 dark:text-white/60">Policy version: December 10, 2026; effective upon publication.</p>
        <nav aria-label="Page sections" className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <a href="#membership" className={linkStyle}>Membership</a>
          <a href="#terms" className={linkStyle}>Terms of use</a>
          <a href="#privacy" className={linkStyle}>Privacy policy</a>
          <a href="#billing" className={linkStyle}>Cancellation and refunds</a>
          <a href="#contact" className={linkStyle}>Contact</a>
        </nav>
      </header>

      <div className="mt-8 space-y-6 text-sm leading-relaxed">
        <aside id="research-preview" className={`${sectionStyle} scroll-mt-6`} aria-label="Research preview restriction">
          <h2 className="text-lg font-semibold">Early research preview — synthetic data only</h2>
          <p className="mt-2">Use synthetic research materials only, on both Free and Pro. Do not upload or enter real participant, confidential, regulated, identifiable or client research data. Paid membership increases resource allowances; it does not change this restriction.</p>
        </aside>

        <section id="membership" className={sectionStyle} aria-labelledby="membership-heading">
          <h2 id="membership-heading" className="text-xl font-semibold">Membership and pricing</h2>
          <p className="mt-2">Free and Pro include the same core research workflows. Pro is an optional individual-account subscription with higher resource allowances.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <article className={sectionStyle}>
              <h3 className="text-lg font-semibold">Free</h3>
              <p className="mt-2 text-2xl font-semibold">$0</p>
              <ul className="mt-4 space-y-2"><li>3 active sponsored Studies</li><li>100 MiB hosted research storage</li><li>1,000 units per new randomization plan</li><li>25 MiB hosted collection data</li></ul>
            </article>
            <article className={sectionStyle}>
              <h3 className="text-lg font-semibold">Pro</h3>
              <p className="mt-2 text-2xl font-semibold">$10 <span className="text-sm font-normal">USD/month + applicable tax</span></p>
              <ul className="mt-4 space-y-2"><li>20 active sponsored Studies</li><li>1 GiB hosted research storage</li><li>10,000 units per new randomization plan</li><li>250 MiB hosted collection data</li></ul>
            </article>
          </div>
          <p className="mt-4">Allowances apply to Studies you sponsor, not every Study you participate in. Archiving frees an active Study slot but does not release hosted storage usage. Existing research and authorized Study access are not automatically removed when membership changes. New operations may be limited by the current allowance. Both plans have a finite 10 MiB cumulative sponsor-wide reserve for responses and corrections to already scheduled assessments when ordinary collection capacity is insufficient. The reserve does not guarantee completion of every assessment.</p>
          <p className="mt-3">Optional AI instrument assistance may be available to Pro members when enabled and within account and service spending limits. Manual instrument editing remains available to both plans.</p>
          <p className="mt-3">Pro renews monthly until canceled. Paid access is made available after payment and subscription verification; it is not granted merely by returning from Checkout. The final payable amount and currency, including applicable taxes, are shown at Checkout. No physical goods are shipped.</p>
        </section>

        <section id="terms" className={sectionStyle} aria-labelledby="terms-heading">
          <h2 id="terms-heading" className="text-xl font-semibold">Terms of use</h2>
          <div className="mt-3 space-y-3">
            <p>You retain your rights in the materials you provide. You must have permission to use and share them and authorize the processing necessary to provide the requested service. Respect the rights and permissions of other Study members.</p>
            <p>Researchers remain responsible for study design, ethical approval where appropriate, participant protection, analysis, verification and reporting. BlindStats is a research aid, not a guarantee of scientific validity, regulatory compliance or a particular research outcome.</p>
            <p>The hosted service is early-stage software and may be unavailable or contain errors. Keep independent copies of important materials, receipts and recovery information. Hosted file delivery is not an archival or disaster-recovery service. Do not depend on the service for critical research activities.</p>
            <p>Do not circumvent quotas or access controls, create accounts to evade restrictions, interfere with service operation, upload malicious content, or attempt unauthorized access. Protect your credentials and promptly report suspected security issues.</p>
            <p>Public research profiles and project publications are optional. Publish only material and attribution you are authorized to share. Do not publish participant information, confidential Study records, unreleased treatment allocations or blinding secrets. Project approval is not scientific verification or a claim of authorship, and does not grant access to private Study records.</p>
            <p>Nothing in these terms limits rights that cannot lawfully be limited. The open-source software license is separate from these terms for the hosted service.</p>
          </div>
        </section>

        <section id="privacy" className={sectionStyle} aria-labelledby="privacy-heading">
          <h2 id="privacy-heading" className="text-xl font-semibold">Privacy policy</h2>
          <div className="mt-3 space-y-3">
            <h3 className="font-semibold">Information and purposes</h3>
            <p>We process account information (email, display name, authentication and account identifiers), Study records and permissions, research-workflow metadata, artifact identifiers and hashes, audit history, hosted research files, feedback and support communications, membership and billing identifiers and statuses, and operational information such as request logs and IP addresses. We use these to provide, secure, maintain and improve the service, administer access and subscriptions, address support requests and meet legal obligations.</p>
            <h3 className="font-semibold">Public profiles and research projects</h3>
            <p>We process professional profile details, independent portfolio entries, project submission and approval records, contributor tags, consent and publication history. Your account display name is visible within your Studies; account email is available to authorized Study managers. Profiles and public projects are private by default. The public service displays only opted-in profile details and approved, released project representations. Contributor attribution and inclusion on a profile require the contributor’s choices and a public profile. You may withdraw attribution or profile visibility; disclosure managers may hide projects and revoke publications. Previous copies, external links and third-party caches may remain outside our control. Approved recognition may persist when a Study is archived or a member leaves, subject to consent and revocation. We do not automatically publish private Study records or host native public research files through this feature.</p>
            <h3 className="font-semibold">Local processing and hosted delivery</h3>
            <p>Certain file operations take place locally in your browser. Persistent workflows register governance records and selected artifacts. Optional hosted delivery stores research materials in private storage. Managed delivery and recipient-only encrypted delivery have different custody and access properties; managed delivery is not end-to-end encryption. Authorized Study members receive information according to the workflow and their permissions. Privileged infrastructure access may be possible in managed mode. Do not submit real participant data or sensitive information in files, Study labels or feedback.</p>
            <h3 className="font-semibold">Service providers and disclosures</h3>
            <p>We use Supabase for authentication, databases and storage, Vercel for application hosting, Resend for authentication email, and Stripe and Link for payment and transaction services. These providers process information relevant to their services, which may involve processing outside your country. Information may also be disclosed to authorized collaborators, service providers assisting with support or security, or when required by law.</p>
            <p>Optional instrument assistance sends the explicitly approved synthetic instruction and, if selected, instrument definition to OpenAI for processing. No collected responses or allocation records are automatically retrieved for this feature. Do not include personal, confidential or real research information. BlindStats records request identifiers, account and Study references and token-cost accounting; it does not store the prompt or suggestion in the AI ledger. OpenAI handles submitted material under its API data terms and retention policies. Suggestions are not saved or published unless you choose to do so.</p>
            <p>Payment details are entered on Stripe-hosted Checkout, not on BlindStats pages. BlindStats receives billing references and subscription information needed to administer membership. Stripe and Link handle payment information under their own privacy terms.</p>
            <h3 className="font-semibold">Cookies and technical information</h3>
            <p>The application uses authentication session cookies. Hosting, authentication and payment providers may collect technical and security information. The BlindStats application does not implement cross-site advertising tracking or a separate response to browser Do Not Track signals. External sites such as Checkout and Link have their own privacy practices.</p>
            <h3 className="font-semibold">Retention and privacy requests</h3>
            <p>Account, Study, audit, hosted file, support and billing information may be retained while needed to operate the service, maintain research records, protect security, resolve disputes and satisfy applicable legal obligations. Archiving and cancellation are not deletion. Some records and backups can persist after a request; there is no automatic deletion deadline for all hosted files. You may contact us to review, correct or request deletion of personal information or exercise other applicable privacy rights. We will assess requests, verify identity as appropriate and explain any applicable retention requirements.</p>
            <p>For account closure, contact product support. Cancel any paid subscription through Link first, or contact us for assistance with cancellation. Closing a BlindStats account must not be treated as cancellation of a separate payment subscription. We handle closure requests individually, including shared Study records and financial records.</p>
            <p>When this policy changes, we will post the revised version here with its effective date and provide notice of material changes through the service or account email as appropriate.</p>
          </div>
        </section>

        <section id="billing" className={sectionStyle} aria-labelledby="billing-heading">
          <h2 id="billing-heading" className="text-xl font-semibold">Subscriptions, cancellation and refunds</h2>
          <div className="mt-3 space-y-3">
            <p>Pro purchases use Stripe Managed Payments, presented to customers as Sold through Link. Link is the merchant of record for these transactions and handles payment-related receipts and transaction support. Mightymetrika remains responsible for product support.</p>
            <p>To prevent future renewals, sign in to your <a className={linkStyle} href="https://app.link.com/">Link account</a> using the email used at Checkout, open Recurring and cancel the subscription before renewal. Cancellation ordinarily takes effect at the end of the current paid period. If you cannot access your purchase, contact Link Support or our product support for assistance.</p>
            <p>Refund requests are handled through <a className={linkStyle} href="https://support.link.com/topics/sold-through-link">Link Support</a> under its <a className={linkStyle} href="https://support.link.com/questions/requesting-a-refund-for-a-sold-through-link-payment">refund eligibility and request procedures</a>, subject to applicable legal rights. Canceling stops future renewal but does not itself request a refund. Nothing here excludes mandatory consumer rights.</p>
          </div>
        </section>

        <section id="contact" className={sectionStyle} aria-labelledby="contact-heading">
          <h2 id="contact-heading" className="text-xl font-semibold">Contact</h2>
          <p className="mt-3">Mightymetrika LLC — product support, account closure and privacy inquiries: <a className={linkStyle} href="mailto:contact@mightymetrika.com">contact@mightymetrika.com</a>.</p>
          <p className="mt-2">For payment, cancellation and refund assistance: <a className={linkStyle} href="https://support.link.com/topics/sold-through-link">Link Support</a>.</p>
        </section>
      </div>
      <p className="mt-8 text-sm"><Link className={linkStyle} href="/login">Return to sign in</Link></p>
    </main>
  );
}
