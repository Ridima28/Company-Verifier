import { beforeEach, describe, expect, it, vi } from "vitest";
import { extractGmail } from "./gmailExtractor";

const STANDARD_GMAIL_HTML = `
  <div role="main">
    <div class="ha">
      <h2 class="hP" data-thread-perm-id="thread-f:1001">Interview Invitation — Senior Analyst</h2>
    </div>
    <div class="adn ads" data-legacy-message-id="18f0001abc">
      <div class="gE">
        <h3>
          <span class="gD" email="recruiter@example-corp.test" name="Alex Rivera">Alex Rivera</span>
        </h3>
        <span class="gH">
          <span class="g3" title="Dec 14, 2026, 10:15 AM">10:15 AM</span>
        </span>
        <div class="hb">
          to <span class="g2" email="candidate@example.org">me</span>
        </div>
      </div>
      <div class="ii gt">
        <div class="a3s aiL">
          <div dir="ltr">
            Hello, we reviewed your profile for our analyst opening.
            Please review the <a href="https://www.google.com/url?q=https%3A%2F%2Fcareers.example-corp.test%2Frole&sa=D">role details</a>
            and our <a href="https://example-corp.test/about">company page</a>.
          </div>
        </div>
      </div>
      <div class="aQH">
        <span class="aZo">
          <span class="aV3">Offer_Overview.pdf</span>
        </span>
      </div>
    </div>
  </div>
`;

const FALLBACK_SELECTORS_HTML = `
  <div role="main">
    <h2 data-thread-perm-id="thread-f:2002">Vendor Onboarding Verification</h2>
    <div role="listitem" data-message-id="#msg-f:2002" aria-expanded="true">
      <header>
        <span data-hovercard-id="ap-team@northstar-labs.test">Northstar Accounts</span>
        <time datetime="2026-12-10T09:30:00Z">Dec 10, 2026</time>
      </header>
      <div role="region" aria-label="Message body">
        <div dir="ltr">
          Please confirm your bank details via <a href="https://portal.northstar-labs.test/verify">our portal</a>.
        </div>
      </div>
      <button aria-label="Attachment: Vendor_Form.docx"></button>
    </div>
  </div>
`;

const LIST_VIEW_HTML = `
  <div role="main">
    <table class="F cf zt">
      <tbody>
        <tr class="zA zE"><td>HR Team</td><td>Quick update</td></tr>
        <tr class="zA yO"><td>Payroll</td><td>Statement ready</td></tr>
      </tbody>
    </table>
    <div style="display: none" aria-hidden="true">
      <h2 class="hP">Cached Old Thread</h2>
      <div class="adn"><span class="gD" email="old@example.test">Old</span><div class="a3s">Old body</div></div>
    </div>
  </div>
`;

const MULTI_MESSAGE_HTML = `
  <div role="main">
    <h2 class="hP">Project Contract Discussion</h2>
    <div class="adn ads" id="msg-1" data-legacy-message-id="111aaa">
      <span class="gD" email="first@acme-vendor.test" name="First Sender">First Sender</span>
      <span class="g3" title="Dec 12, 2026, 9:00 AM">Dec 12</span>
      <div class="a3s aiL"><button id="focus-target">Details</button>First message body content.</div>
    </div>
    <div class="adn ads" id="msg-2" data-legacy-message-id="222bbb">
      <span class="gD" email="second@acme-vendor.test" name="Second Sender">Second Sender</span>
      <span class="g3" title="Dec 13, 2026, 2:00 PM">Dec 13</span>
      <div class="a3s aiL">Second message body content.</div>
    </div>
    <div class="adn ads" id="msg-3" aria-expanded="false" data-legacy-message-id="333ccc">
      <span class="gD" email="third@acme-vendor.test" name="Third Sender">Third Sender</span>
      <div class="kv">Collapsed summary snippet</div>
    </div>
  </div>
`;

const BROKEN_SELECTORS_HTML = `
  <div role="main">
    <div class="adn">
      <div class="header-changed">Sender hidden in unknown element</div>
      <div class="body-changed">Unrecognized body container</div>
    </div>
  </div>
`;

describe("extractGmail", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    window.history.replaceState({}, "", "/mail/u/0/#inbox/FMfcgzSample");
  });

  it("extracts standard Gmail email fields, unwrapped links, attachments, and diagnostics", () => {
    document.body.innerHTML = STANDARD_GMAIL_HTML;
    const res = extractGmail();

    expect(res.ok).toBe(true);
    expect(res.messageId).toBe("18f0001abc");
    expect(res.email).toEqual({
      sender_name: "Alex Rivera",
      sender_email: "recruiter@example-corp.test",
      recipient_email: "candidate@example.org",
      subject: "Interview Invitation — Senior Analyst",
      date: "Dec 14, 2026, 10:15 AM",
      body: expect.stringContaining("Hello, we reviewed your profile"),
      links: ["https://careers.example-corp.test/role", "https://example-corp.test/about"],
      attachments: [{ name: "Offer_Overview.pdf", mime: "", size: undefined }],
      auth_headers: {},
    });
    expect(res.diagnostics?.view).toBe("email");
    expect(res.diagnostics?.counts.divAdn).toBe(1);
    expect(res.diagnostics?.missingFields).toEqual([]);
  });

  it("extracts email using fallback aria/data/role selectors when standard classes are absent", () => {
    document.body.innerHTML = FALLBACK_SELECTORS_HTML;
    const res = extractGmail();

    expect(res.ok).toBe(true);
    expect(res.email?.subject).toBe("Vendor Onboarding Verification");
    expect(res.email?.sender_email).toBe("ap-team@northstar-labs.test");
    expect(res.email?.sender_name).toBe("Northstar Accounts");
    expect(res.email?.date).toBe("2026-12-10T09:30:00Z");
    expect(res.email?.body).toContain("Please confirm your bank details");
    expect(res.email?.links).toEqual(["https://portal.northstar-labs.test/verify"]);
    expect(res.email?.attachments).toEqual([{ name: "Vendor_Form.docx", mime: "", size: undefined }]);
    expect(res.diagnostics?.fields.subject.selector).toBe("h2[data-thread-perm-id]");
    expect(res.diagnostics?.fields.senderEmail.selector).toBe('[data-hovercard-id*="@"]');
  });

  it("detects conversation list view even if a cached thread exists hidden in the DOM", () => {
    document.body.innerHTML = LIST_VIEW_HTML;
    const res = extractGmail();

    expect(res.ok).toBe(false);
    expect(res.errorCode).toBe("NO_OPEN_EMAIL");
    expect(res.diagnostics?.view).toBe("list");
    expect(res.diagnostics?.counts.listRows).toBe(2);
    expect(res.diagnostics?.counts.divAdn).toBe(1);
    expect(res.diagnostics?.counts.visibleMessages).toBe(0);
  });

  it("picks the focused message in a multi-message thread rather than always picking the bottom message", () => {
    document.body.innerHTML = MULTI_MESSAGE_HTML;
    const focusTarget = document.getElementById("focus-target") as HTMLButtonElement;
    focusTarget.focus();

    const res = extractGmail();
    expect(res.ok).toBe(true);
    expect(res.email?.sender_email).toBe("first@acme-vendor.test");
    expect(res.email?.body).toContain("First message body content");
    expect(res.messageId).toBe("111aaa");
  });

  it("picks the message most visible in the viewport when no element is focused", () => {
    document.body.innerHTML = MULTI_MESSAGE_HTML;
    const msg1 = document.getElementById("msg-1") as HTMLElement;
    const msg2 = document.getElementById("msg-2") as HTMLElement;

    vi.spyOn(msg1, "getBoundingClientRect").mockReturnValue({
      top: 40, bottom: 540, left: 0, right: 600, width: 600, height: 500, x: 0, y: 40, toJSON: () => ({}),
    });
    vi.spyOn(msg2, "getBoundingClientRect").mockReturnValue({
      top: 720, bottom: 1100, left: 0, right: 600, width: 600, height: 380, x: 0, y: 720, toJSON: () => ({}),
    });

    const originalInnerHeight = window.innerHeight;
    Object.defineProperty(window, "innerHeight", { value: 768, configurable: true });
    try {
      const res = extractGmail();
      expect(res.ok).toBe(true);
      expect(res.email?.sender_email).toBe("first@acme-vendor.test");
      expect(res.messageId).toBe("111aaa");
    } finally {
      Object.defineProperty(window, "innerHeight", { value: originalInnerHeight, configurable: true });
      vi.restoreAllMocks();
    }
  });

  it("reports SELECTORS_FAILED with per-field diagnostics when container exists but critical fields fail", () => {
    document.body.innerHTML = BROKEN_SELECTORS_HTML;
    const res = extractGmail();

    expect(res.ok).toBe(false);
    expect(res.errorCode).toBe("SELECTORS_FAILED");
    expect(res.diagnostics?.counts.divAdn).toBe(1);
    expect(res.diagnostics?.fields.messageContainer.found).toBe(true);
    expect(res.diagnostics?.fields.senderEmail.found).toBe(false);
    expect(res.diagnostics?.fields.body.found).toBe(false);
    expect(res.diagnostics?.missingFields).toEqual(expect.arrayContaining(["senderEmail", "body", "subject", "date"]));
  });

  it("is 100% self-contained when serialized for chrome.scripting.executeScript", () => {
    document.body.innerHTML = STANDARD_GMAIL_HTML;
    const serialized = new Function(`return (${extractGmail.toString()})();`) as typeof extractGmail;
    const res = serialized();

    expect(res.ok).toBe(true);
    expect(res.email?.sender_email).toBe("recruiter@example-corp.test");
  });
});
