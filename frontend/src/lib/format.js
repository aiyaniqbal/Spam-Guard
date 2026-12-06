export function verdictToken(verdict) {
  const v = String(verdict || "").toLowerCase();
  if (v === "spam") return "[SPAM]";
  if (v === "ham") return "[NOT_SPAM]";
  return "[UNCERTAIN]";
}

export function verdictLabelPlain(verdict) {
  const v = String(verdict || "").toLowerCase();
  if (v === "spam") return "Spam";
  if (v === "ham") return "Not Spam";
  return "Uncertain";
}

export function verdictTextColor(verdict) {
  const v = String(verdict || "").toLowerCase();
  if (v === "spam") return "text-danger";
  if (v === "ham") return "text-safe";
  return "text-warn";
}

export function verdictBarBg(verdict) {
  const v = String(verdict || "").toLowerCase();
  if (v === "spam") return "bg-danger";
  if (v === "ham") return "bg-safe";
  return "bg-warn";
}

export function formatUtcTimestamp(isoStr) {
  if (!isoStr) return "---- -- -- --:--:--Z";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 20);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}Z`;
}

export function formatUtcClock(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`;
}

export function truncateSingleLine(text, maxLen = 78) {
  const compact = String(text || "").replace(/\s+/g, " ").trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, Math.max(1, maxLen - 3))}...`;
}

export function csvEscapeCell(value) {
  let str = value == null ? "" : String(value);
  if (str && ["=", "+", "-", "@"].includes(str[0])) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (inQuotes) {
      if (ch === '"' && csvText[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cur);
      cur = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && csvText[i + 1] === "\n") i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.length || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

export const SAMPLE_FILES = [
  {
    name: "otp_scam.txt",
    tag: "smishing",
    text: "URGENT! Your bank account is blocked. Verify OTP 847291 immediately to avoid suspension. Click http://bit.ly/bank-kyc",
  },
  {
    name: "upi_kyc.txt",
    tag: "collect",
    text: "Dear customer your UPI ID will be suspended in 2 hours. Approve Rs 1 collect request at http://192.168.1.5/upi to keep active.",
  },
  {
    name: "delivery_phish.txt",
    tag: "parcel",
    text: "USPS: Your package cannot be delivered due to unpaid $2.99 shipping fee. Reschedule at https://usps-redeliver.top",
  },
  {
    name: "task_scam.txt",
    tag: "job_fraud",
    text: "Part time job! Earn Rs 5000 daily liking YouTube videos from home. WhatsApp 9876543210 now to start.",
  },
  {
    name: "prize_lure.txt",
    tag: "lottery",
    text: "Congratulations! Your mobile number won 1 crore jackpot from 1XBET. Claim and withdraw reward now at http://bit.ly/win-prize",
  },
  {
    name: "hdfc_otp_legit.txt",
    tag: "service_ham",
    text: "Your HDFC Bank OTP for transaction of Rs 1,250 is 492817. Do not share it with anyone. Valid for 5 minutes.",
  },
  {
    name: "casual_chat.txt",
    tag: "ham",
    text: "Hey, are we still meeting at the bank between 2 and 4 pm? Wonderful weather today!",
  },
];

export const BATCH_SAMPLE_LINES = [
  "URGENT! Your bank account is blocked. Verify OTP 847291 immediately at http://bit.ly/bank-kyc",
  "Hey bro, are we still meeting for lunch at 1pm?",
  "USPS: Your package cannot be delivered due to unpaid $2.99 fee. Visit https://usps-redeliver.top",
  "Your HDFC Bank OTP for transaction of Rs 1,250 is 492817. Do not share it with anyone.",
  "Part time job! Earn Rs 5000 daily liking YouTube videos. WhatsApp 9876543210 now.",
];
