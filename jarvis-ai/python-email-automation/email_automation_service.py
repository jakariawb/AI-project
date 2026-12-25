import argparse
import base64
import json
import mimetypes
import os
import re
import smtplib
import socket
import ssl
import sys
import uuid
from email.message import EmailMessage
from email.utils import formataddr
from pathlib import Path
from typing import Any, Dict, List, Optional

import requests
from dotenv import load_dotenv

BACKEND_ENV_PATH = Path(__file__).resolve().parent.parent / "backend" / ".env"
if BACKEND_ENV_PATH.exists():
    load_dotenv(BACKEND_ENV_PATH, override=True)

EMAIL_REGEX = re.compile(r"[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}")
BANGLA_REGEX = re.compile(r"[\u0980-\u09FF]")


def extract_emails(*sources: str) -> List[str]:
    seen = set()
    ordered: List[str] = []
    for src in sources:
        for match in EMAIL_REGEX.findall(src or ""):
            normalized = match.strip().lower()
            if normalized and normalized not in seen:
                seen.add(normalized)
                ordered.append(normalized)
    return ordered


def _heuristic_job_role(command: str) -> str:
    raw = (command or "").strip()
    patterns = [
        r"(?:for\s+(?:the\s+)?(?:position|role|post)\s+of\s+)([A-Za-z0-9\s/&+\-]{2,60})",
        r"(?:applying\s+for\s+)([A-Za-z0-9\s/&+\-]{2,60})",
        r"([A-Za-z][A-Za-z0-9\s/&+\-]{2,55}?)\s*(?:পদের\s*জন্য|পদে|রোল|role|position)",
        r"(?:role\s*[:\-]\s*)([^\n,.।]{2,60})",
    ]
    for pat in patterns:
        m = re.search(pat, raw, flags=re.IGNORECASE)
        if m:
            candidate = m.group(1).strip(" .,:;।\"'")
            if candidate:
                return candidate
    return ""
# ekge blub hmek gojj


def _heuristic_attach_cv(command: str) -> bool:
    lower = (command or "").lower()
    if any(kw in lower for kw in ["without cv", "no cv", "cv ছাড়া", "সিভি ছাড়া"]):
        return False
    if any(kw in lower for kw in ["cv", "resume", "সিভি", "রিজিউম", "জীবনবৃত্তান্ত"]):
        return True
    return True


def _heuristic_draft(
    command: str = "",
    job_role: str = "",
    sender_name: str = "Applicant",
    has_cv: bool = True,
    requested_lang: str = "auto",
) -> Dict[str, Any]:
    role = (job_role or "").strip() or _heuristic_job_role(command)
    req_l = (requested_lang or "auto").lower()
    wants_bn = req_l.startswith("bn") or (
        "বাংলা" in (command or "") or "bangla" in (command or "").lower()
    )

    if wants_bn:
        subject = (
            f"{role} পদের জন্য আবেদন ও জীবনবৃত্তান্ত"
            if role
            else "চাকরির আবেদন ও জীবনবৃত্তান্ত (CV)"
        )
        cv_line = "সাথে আমার আপডেট করা CV সংযুক্ত করা হলো।" if has_cv else ""
        body = (
            "সম্মানিত নিয়োগকর্তা,\n\n"
            f"আশা করি ভালো আছেন। আমি {role + ' পদের জন্য ' if role else ''}আপনার প্রতিষ্ঠানে কাজের আগ্রহ প্রকাশ করছি।\n\n"
            f"আমার দক্ষতা, প্রজেক্ট এবং কাজের অভিজ্ঞতা আপনার টিমের জন্য উপযোগী হবে বলে আমি বিশ্বাস করি। {cv_line}\n\n"
            "আপনার মূল্যবান সময়ের জন্য ধন্যবাদ। বিস্তারিত সাক্ষাৎকারের সুযোগ পেলে কৃতজ্ঞ থাকব।\n\n"
            "বিনীত,\n"
            f"{sender_name}"
        )
        return {"subject": subject, "body": body, "language": "bn", "jobRole": role, "draftedBy": "heuristic"}

    subject = (
        f"Application for {role} Position - {sender_name}"
        if role
        else f"Job Application & Resume - {sender_name}"
    )
    cv_sentence = (
        "I have attached my updated CV for your review."
        if has_cv
        else "I would be glad to share my portfolio and detailed qualifications upon request."
    )
    role_clause = f"for the {role} position" if role else "regarding suitable opportunities"
    body = (
        "Dear Hiring Manager,\n\n"
        "I hope this email finds you well.\n\n"
        f"I am writing to express my strong interest in applying {role_clause} with your team. "
        "I bring hands-on technical experience, strong problem-solving skills, and a commitment to delivering clean, reliable work. "
        f"{cv_sentence}\n\n"
        "Thank you for your time and consideration. I look forward to the opportunity to discuss how I can contribute to your organization.\n\n"
        "Best regards,\n"
        f"{sender_name}"
    )
    return {"subject": subject, "body": body, "language": "en", "jobRole": role, "draftedBy": "heuristic"}


def _call_llm_json(system_prompt: str, user_payload: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        return None

    is_groq = api_key.startswith("gsk_")
    base_url = os.getenv("OPENAI_BASE_URL", "").strip() or (
        "https://api.groq.com/openai/v1" if is_groq else "https://api.openai.com/v1"
    )
    raw_model = os.getenv("OPENAI_MODEL", "").strip() or (
        "openai/gpt-oss-120b" if is_groq else "gpt-4o-mini"
    )
    model = "openai/gpt-oss-120b" if is_groq and raw_model.startswith("gpt-") else raw_model

    try:
        resp = requests.post(
            f"{base_url.rstrip('/')}/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": model,
                "temperature": 0.25,
                "max_tokens": 700,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": json.dumps(user_payload, ensure_ascii=False)},
                ],
            },
            timeout=20,
        )
        resp.raise_for_status()
        content = resp.json()["choices"][0]["message"]["content"]
        return json.loads(content)
    except Exception:
        return None


def parse_and_draft_email_command(payload: Dict[str, Any]) -> Dict[str, Any]:
    command = (payload.get("command") or "").strip()
    extra_emails_text = (payload.get("extraEmailsText") or "").strip()
    sender_name = (payload.get("senderName") or "Applicant").strip()
    has_cv = bool(payload.get("hasCv", True))
    cv_summary = (payload.get("cvSummary") or "").strip()[:1500]
    requested_lang = (payload.get("language") or "auto").strip()

    recipients = extract_emails(command, extra_emails_text)
    fallback_attach = _heuristic_attach_cv(command)
    fallback = _heuristic_draft(
        command=command,
        sender_name=sender_name,
        has_cv=has_cv and fallback_attach,
        requested_lang=requested_lang,
    )

    system_prompt = (
        "You are an Email Automation Assistant. Given a user instruction in Bangla, Banglish, or English, "
        "extract email intent and write a clean, polished, ready-to-send email subject and body.\n"
        "Rules:\n"
        "1. Do NOT invent recipient email addresses; return only valid emails found in the input (plus any already provided).\n"
        "2. If the user mentions a job role (e.g. 'Junior Web Developer'), tailor the email specifically for that role.\n"
        "3. Write professional English for job/CV emails unless the user explicitly asks for the email body to be written in Bangla.\n"
        "4. Sign off using senderName.\n"
        "5. Respond ONLY with valid JSON: "
        '{"recipients": [string], "jobRole": string, "attachCv": boolean, "subject": string, "body": string, "language": "en"|"bn"}.'
    )

    llm_res = _call_llm_json(
        system_prompt,
        {
            "command": command,
            "extraEmailsText": extra_emails_text,
            "extractedEmails": recipients,
            "senderName": sender_name,
            "hasCvAttached": has_cv,
            "cvSnippet": cv_summary,
            "requestedLanguage": requested_lang,
        },
    )

    if llm_res and llm_res.get("subject") and llm_res.get("body"):
        llm_emails = extract_emails(" ".join(llm_res.get("recipients") or []))
        merged_recipients = extract_emails(" ".join(recipients + llm_emails))
        return {
            "success": True,
            "recipients": merged_recipients,
            "jobRole": str(llm_res.get("jobRole") or fallback["jobRole"]).strip(),
            "attachCv": bool(llm_res.get("attachCv", fallback_attach)),
            "subject": str(llm_res["subject"]).strip(),
            "body": str(llm_res["body"]).strip(),
            "language": "bn" if llm_res.get("language") == "bn" else "en",
            "parsedBy": "llm",
        }

    return {
        "success": True,
        "recipients": recipients,
        "jobRole": fallback["jobRole"],
        "attachCv": fallback_attach,
        "subject": fallback["subject"],
        "body": fallback["body"],
        "language": fallback["language"],
        "parsedBy": "heuristic",
    }


def _resolve_mime(attachment_path: str, attachment_name: str) -> tuple[str, str]:
    ext = Path(attachment_name or attachment_path).suffix.lower()
    if ext == ".pdf":
        return ("application", "pdf")
    if ext == ".docx":
        return ("application", "vnd.openxmlformats-officedocument.wordprocessingml.document")
    if ext == ".doc":
        return ("application", "msword")
    guessed, _ = mimetypes.guess_type(attachment_name or attachment_path)
    if guessed and "/" in guessed:
        main_t, sub_t = guessed.split("/", 1)
        return (main_t, sub_t)
    return ("application", "octet-stream")


def _build_mime_message(
    from_addr: str,
    sender_name: str,
    to_email: str,
    subject: str,
    body: str,
    attachment_bytes: Optional[bytes] = None,
    attachment_name: str = "",
    attachment_mime: tuple[str, str] = ("application", "octet-stream"),
) -> EmailMessage:
    msg = EmailMessage()
    msg["From"] = formataddr((sender_name, from_addr)) if sender_name else from_addr
    msg["To"] = to_email
    msg["Subject"] = subject
    msg["Message-ID"] = f"<{uuid.uuid4().hex}@nexus-personal-assistant.local>"
    msg.set_content(body, subtype="plain", charset="utf-8")

    if attachment_bytes and attachment_name:
        maintype, subtype = attachment_mime
        msg.add_attachment(
            attachment_bytes,
            maintype=maintype,
            subtype=subtype,
            filename=attachment_name,
        )
    return msg


class _SniSmtpSsl(smtplib.SMTP_SSL):
    def __init__(self, verify_hostname: str, **kwargs):
        self._verify_hostname = verify_hostname
        super().__init__(**kwargs)

    def _get_socket(self, host, port, timeout):
        sock = socket.create_connection((host, port), timeout, self.source_address)
        return self.context.wrap_socket(sock, server_hostname=self._verify_hostname)


def _open_smtp_attempt(
    connect_host: str,
    verify_hostname: str,
    port: int,
    use_ssl: bool,
    sender_email: str,
    app_password: str,
    initial_response_ok: bool = True,
):
    ctx = ssl.create_default_context()
    step = "connect"
    server_banner = ""
    auth_mechs = ""
    try:
        if use_ssl:
            server = _SniSmtpSsl(verify_hostname, local_hostname="localhost", timeout=15, context=ctx)
            server.connect(connect_host, port)
            step = "ehlo"
            server._host = verify_hostname
            server.ehlo()
        else:
            server = smtplib.SMTP(local_hostname="localhost", timeout=15)
            server.connect(connect_host, port)
            step = "ehlo"
            server._host = verify_hostname
            server.ehlo()
            step = "starttls"
            server.starttls(context=ctx)
            step = "ehlo_tls"
            server.ehlo()
        server_banner = (
            (server.ehlo_resp or b"").decode("utf-8", errors="replace").splitlines()[0][:80]
            if server.ehlo_resp
            else ""
        )
        auth_mechs = str(server.esmtp_features.get("auth", ""))
        step = "login"
        server.login(sender_email, app_password, initial_response_ok=initial_response_ok)
        return server
    except smtplib.SMTPAuthenticationError:
        raise
    except Exception as exc:
        extra = f" (banner='{server_banner}', auth='{auth_mechs}')" if step == "login" and server_banner else ""
        raise RuntimeError(f"[{step}] {exc}{extra}") from exc


def _connect_smtp_with_fallback(smtp_host: str, smtp_port: int, sender_email: str, app_password: str):
    is_gmail_host = smtp_host.lower() in ("smtp.gmail.com", "smtp.googlemail.com")
    if is_gmail_host and smtp_port not in (465, 587):
        attempts = [(465, True), (587, False)]
    elif smtp_port == 465:
        attempts = [(465, True), (587, False)]
    else:
        attempts = [(smtp_port, False), (465, True), (587, False)]

    # Deduplicate while preserving order
    seen_attempts = set()
    ordered_attempts = []
    for p, is_ssl in attempts:
        if (p, is_ssl) not in seen_attempts:
            seen_attempts.add((p, is_ssl))
            ordered_attempts.append((p, is_ssl))

    ipv4_host = None
    try:
        infos = socket.getaddrinfo(smtp_host, None, socket.AF_INET, socket.SOCK_STREAM)
        if infos:
            ipv4_host = infos[0][4][0]
    except Exception:
        ipv4_host = None

    errors = []
    for port, use_ssl in ordered_attempts:
        mode_label = f"{'SMTP_SSL' if use_ssl else 'STARTTLS'} port {port}"
        # Prefer IPv4 first if available since many Windows networks drop IPv6 SMTP sockets
        targets = (
            [(ipv4_host, f"{mode_label} (IPv4)"), (smtp_host, mode_label)]
            if ipv4_host and ipv4_host != smtp_host
            else [(smtp_host, mode_label)]
        )
        for target_host, label in targets:
            try:
                srv = _open_smtp_attempt(
                    target_host,
                    smtp_host,
                    port,
                    use_ssl,
                    sender_email,
                    app_password,
                    initial_response_ok=(port != 587),
                )
                return srv, label
            except smtplib.SMTPAuthenticationError as auth_exc:
                raise auth_exc
            except Exception as exc:
                errors.append(f"{label}: {exc}")

    raise RuntimeError(" | ".join(errors))


def test_email_connection(payload: Dict[str, Any]) -> Dict[str, Any]:
    cfg = payload.get("senderConfig") or {}
    provider = (cfg.get("provider") or "smtp").lower()
    sender_email = (
        cfg.get("gmailAddress")
        or os.getenv("GMAIL_USER")
        or os.getenv("SMTP_USER")
        or ""
    ).strip()
    app_password = re.sub(
        r"\s+",
        "",
        str(
            cfg.get("gmailAppPassword")
            or os.getenv("GMAIL_APP_PASSWORD")
            or os.getenv("SMTP_PASS")
            or ""
        ),
    )
    access_token = (cfg.get("gmailAccessToken") or os.getenv("GMAIL_ACCESS_TOKEN") or "").strip()
    smtp_host = (cfg.get("smtpHost") or os.getenv("SMTP_HOST") or "smtp.gmail.com").strip()
    smtp_port = int(cfg.get("smtpPort") or os.getenv("SMTP_PORT") or 587)

    if provider == "gmail_api" or (access_token and not app_password):
        if not access_token:
            return {"success": False, "error": "Gmail API Access Token is not set."}
        resp = requests.get(
            "https://www.googleapis.com/oauth2/v3/tokeninfo",
            params={"access_token": access_token},
            timeout=15,
        )
        if not resp.ok:
            return {"success": False, "error": f"Gmail OAuth token invalid or expired ({resp.status_code}). Reconnect Google Sign-In."}
        info = resp.json()
        scopes = info.get("scope", "")
        if "gmail.send" not in scopes and "mail.google.com" not in scopes:
            return {
                "success": False,
                "error": "OAuth token is missing the gmail.send permission. Click Connect Gmail with Google again.",
            }
        return {
            "success": True,
            "detail": f"Gmail API token active (expires in {info.get('expires_in', '?')}s) for {info.get('email') or sender_email or 'Google account'}",
        }

    if not sender_email or not app_password:
        return {"success": False, "error": "Sender email & Gmail App Password are required."}

    server = None
    try:
        server, mode_used = _connect_smtp_with_fallback(smtp_host, smtp_port, sender_email, app_password)
        return {"success": True, "detail": f"Authenticated to {smtp_host} ({mode_used}) as {sender_email}"}
    except smtplib.SMTPAuthenticationError as auth_exc:
        return {
            "success": False,
            "error": (
                f"Gmail authentication rejected ({auth_exc.smtp_code}). "
                "Verify 2-Step Verification is enabled and use a fresh 16-character Google App Password."
            ),
        }
    except Exception as exc:
        return {
            "success": False,
            "error": (
                f"SMTP connection failed ({exc}). "
                "If your Wi-Fi, ISP, or Antivirus Mail Shield blocks SMTP ports 587 & 465, try disabling Mail Shield or using Gmail API OAuth Token."
            ),
        }
    finally:
        if server is not None:
            try:
                server.quit()
            except Exception:
                pass


def send_bulk_emails(payload: Dict[str, Any]) -> Dict[str, Any]:
    recipients = payload.get("recipients") or []
    default_subject = (payload.get("subject") or "").strip()
    default_body = (payload.get("body") or "").strip()
    attachment_path = (payload.get("attachmentPath") or "").strip()
    attachment_name = (payload.get("attachmentName") or "").strip()
    dry_run = bool(payload.get("dryRun", False))

    cfg = payload.get("senderConfig") or {}
    provider = (cfg.get("provider") or "smtp").lower()
    sender_name = (cfg.get("senderName") or "Personal Assistant User").strip()
    sender_email = (
        cfg.get("gmailAddress")
        or os.getenv("GMAIL_USER")
        or os.getenv("SMTP_USER")
        or ""
    ).strip()
    app_password = re.sub(
        r"\s+",
        "",
        str(
            cfg.get("gmailAppPassword")
            or os.getenv("GMAIL_APP_PASSWORD")
            or os.getenv("SMTP_PASS")
            or ""
        ),
    )
    access_token = (cfg.get("gmailAccessToken") or os.getenv("GMAIL_ACCESS_TOKEN") or "").strip()
    smtp_host = (cfg.get("smtpHost") or os.getenv("SMTP_HOST") or "smtp.gmail.com").strip()
    smtp_port = int(cfg.get("smtpPort") or os.getenv("SMTP_PORT") or 587)

    if not recipients:
        return {"success": False, "error": "At least one recipient email address is required.", "results": []}

    attachment_bytes: Optional[bytes] = None
    attachment_mime = ("application", "octet-stream")
    if attachment_path:
        att_file = Path(attachment_path)
        if not att_file.exists():
            return {"success": False, "error": "Attached CV file could not be found on disk.", "results": []}
        attachment_bytes = att_file.read_bytes()
        if not attachment_name:
            attachment_name = att_file.name
        attachment_mime = _resolve_mime(attachment_path, attachment_name)

    results: List[Dict[str, Any]] = []

    if dry_run:
        for item in recipients:
            to_email = (item.get("email") if isinstance(item, dict) else str(item)).strip().lower()
            subj = (item.get("subject") if isinstance(item, dict) else None) or default_subject
            body = (item.get("body") if isinstance(item, dict) else None) or default_body
            msg = _build_mime_message(
                sender_email or "dryrun@example.com",
                sender_name,
                to_email,
                subj,
                body,
                attachment_bytes,
                attachment_name,
                attachment_mime,
            )
            results.append(
                {
                    "email": to_email,
                    "status": "sent",
                    "messageId": msg["Message-ID"],
                    "detail": f"Dry-run validated ({len(msg.as_bytes())} bytes)",
                }
            )
        return {"success": True, "sentCount": len(results), "failedCount": 0, "results": results}

    # Mode 1: Gmail REST API via OAuth Access Token
    if provider == "gmail_api" or (access_token and not app_password):
        if not access_token:
            return {
                "success": False,
                "error": "Gmail API Access Token is required for Gmail API mode.",
                "results": [],
            }
        from_addr = sender_email or "me"
        for item in recipients:
            to_email = (item.get("email") if isinstance(item, dict) else str(item)).strip().lower()
            subj = (item.get("subject") if isinstance(item, dict) else None) or default_subject
            body = (item.get("body") if isinstance(item, dict) else None) or default_body
            try:
                msg = _build_mime_message(
                    from_addr,
                    sender_name,
                    to_email,
                    subj,
                    body,
                    attachment_bytes,
                    attachment_name,
                    attachment_mime,
                )
                raw_b64 = base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii")
                resp = requests.post(
                    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
                    headers={
                        "Authorization": f"Bearer {access_token}",
                        "Content-Type": "application/json",
                    },
                    json={"raw": raw_b64},
                    timeout=20,
                )
                if not resp.ok:
                    results.append(
                        {
                            "email": to_email,
                            "status": "failed",
                            "error": f"Gmail API HTTP {resp.status_code}: {resp.text[:180]}",
                        }
                    )
                else:
                    api_id = resp.json().get("id", "")
                    results.append(
                        {
                            "email": to_email,
                            "status": "sent",
                            "messageId": api_id or msg["Message-ID"],
                            "detail": "Sent via Gmail API",
                        }
                    )
            except Exception as exc:
                results.append({"email": to_email, "status": "failed", "error": str(exc)})

        sent_count = sum(1 for r in results if r["status"] == "sent")
        return {
            "success": sent_count > 0,
            "sentCount": sent_count,
            "failedCount": len(results) - sent_count,
            "results": results,
        }

    # Mode 2: Secure Gmail / Custom SMTP
    if not sender_email or not app_password:
        return {
            "success": False,
            "error": (
                "Sender email & Gmail App Password (or SMTP credentials) are not configured. "
                "Add them in the Email Setup section or backend/.env."
            ),
            "results": [],
        }

    server = None
    try:
        server, mode_used = _connect_smtp_with_fallback(smtp_host, smtp_port, sender_email, app_password)

        for item in recipients:
            to_email = (item.get("email") if isinstance(item, dict) else str(item)).strip().lower()
            subj = (item.get("subject") if isinstance(item, dict) else None) or default_subject
            body = (item.get("body") if isinstance(item, dict) else None) or default_body
            try:
                msg = _build_mime_message(
                    sender_email,
                    sender_name,
                    to_email,
                    subj,
                    body,
                    attachment_bytes,
                    attachment_name,
                    attachment_mime,
                )
                server.send_message(msg)
                results.append(
                    {
                        "email": to_email,
                        "status": "sent",
                        "messageId": msg["Message-ID"],
                        "detail": f"Sent via {smtp_host} ({mode_used})",
                    }
                )
            except Exception as exc:
                results.append({"email": to_email, "status": "failed", "error": str(exc)})
    except smtplib.SMTPAuthenticationError as auth_exc:
        err_msg = (
            f"Gmail authentication failed ({auth_exc.smtp_code}). "
            "Use a valid 16-character Google App Password (with 2-Step Verification turned on)."
        )
        for item in recipients:
            to_email = (item.get("email") if isinstance(item, dict) else str(item)).strip().lower()
            if not any(r["email"] == to_email for r in results):
                results.append({"email": to_email, "status": "failed", "error": err_msg})
        return {
            "success": False,
            "error": err_msg,
            "sentCount": sum(1 for r in results if r["status"] == "sent"),
            "failedCount": sum(1 for r in results if r["status"] == "failed"),
            "results": results,
        }
    except Exception as exc:
        err_msg = (
            f"SMTP connection/authentication error: {exc}. "
            "Check Firewall/Antivirus Mail Shield (blocking ports 587/465) or use Gmail API mode."
        )
        for item in recipients:
            to_email = (item.get("email") if isinstance(item, dict) else str(item)).strip().lower()
            if not any(r["email"] == to_email for r in results):
                results.append({"email": to_email, "status": "failed", "error": err_msg})
        return {
            "success": False,
            "error": err_msg,
            "sentCount": sum(1 for r in results if r["status"] == "sent"),
            "failedCount": sum(1 for r in results if r["status"] == "failed"),
            "results": results,
        }
    finally:
        if server is not None:
            try:
                server.quit()
            except Exception:
                pass

    sent_count = sum(1 for r in results if r["status"] == "sent")
    return {
        "success": sent_count > 0,
        "sentCount": sent_count,
        "failedCount": len(results) - sent_count,
        "results": results,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="NEXUS AI Python Email Automation Service")
    parser.add_argument("--mode", required=True, choices=["parse", "draft", "send", "test"])
    parser.add_argument("--stdin", action="store_true")
    args = parser.parse_args()

    try:
        payload = json.loads(sys.stdin.read() or "{}") if args.stdin else {}
        if args.mode in ("parse", "draft"):
            result = parse_and_draft_email_command(payload)
        elif args.mode == "send":
            result = send_bulk_emails(payload)
        elif args.mode == "test":
            result = test_email_connection(payload)
        else:
            result = {"success": False, "error": "Unknown mode"}
    except Exception as exc:
        result = {"success": False, "error": str(exc)}

    sys.stdout.buffer.write(json.dumps(result, ensure_ascii=False).encode("utf-8"))
    sys.stdout.buffer.flush()
    return 0 if result.get("success", True) else 1


if __name__ == "__main__":
    raise SystemExit(main())
