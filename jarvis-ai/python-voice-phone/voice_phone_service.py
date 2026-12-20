import argparse
import base64
import json
import os
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

import requests
import speech_recognition as sr
from dotenv import load_dotenv
from gtts import gTTS

# Load backend/.env when present so LLM & messaging credentials work seamlessly
BACKEND_ENV_PATH = Path(__file__).resolve().parent.parent / "backend" / ".env"
if BACKEND_ENV_PATH.exists():
    load_dotenv(BACKEND_ENV_PATH)

BANGLA_REGEX = re.compile(r"[\u0980-\u09FF]")


def detect_language(text: str, requested: str = "auto") -> str:
    req = (requested or "auto").lower()
    if req.startswith("bn"):
        return "bn"
    if req.startswith("en"):
        return "en"
    return "bn" if BANGLA_REGEX.search(text or "") else "en"


def recognize_speech_from_wav(audio_path: str, lang: str = "bn-BD") -> Dict[str, Any]:
    recognizer = sr.Recognizer()
    with sr.AudioFile(audio_path) as source:
        audio_data = recognizer.record(source)

    rec_lang = "en-US" if (lang or "").lower().startswith("en") else "bn-BD"
    try:
        text = recognizer.recognize_google(audio_data, language=rec_lang)
        return {"success": True, "text": text.strip(), "engine": "python-speech-recognition", "lang": rec_lang}
    except sr.UnknownValueError:
        return {"success": False, "text": "", "error": "Could not understand the spoken audio."}
    except sr.RequestError as exc:
        return {"success": False, "text": "", "error": f"Speech recognition service error: {exc}"}


def synthesize_tts_mp3(text: str, out_path: str, lang: str = "auto") -> Dict[str, Any]:
    clean_text = re.sub(r"\s+", " ", (text or "").strip())
    if not clean_text:
        raise ValueError("Text is required for TTS generation.")

    target_lang = detect_language(clean_text, lang)
    out_file = Path(out_path)
    out_file.parent.mkdir(parents=True, exist_ok=True)

    tts = gTTS(text=clean_text, lang=target_lang, slow=False)
    tts.save(str(out_file))

    return {
        "success": True,
        "outPath": str(out_file),
        "lang": target_lang,
        "sizeBytes": out_file.stat().st_size,
        "engine": "python-gtts",
    }


def _extract_recipient_hint(lower_text: str) -> str:
    # Look for patterns like "আমার বন্ধুকে", "বন্ধুকে", "to mom", "to my friend"
    bn_match = re.search(r"(?:আমার\s+)?([\u0980-\u09FF]{2,20})(?:কে|ের কাছে)\b", lower_text)
    if bn_match:
        return bn_match.group(1).strip()
    en_match = re.search(r"\bto\s+(?:my\s+)?([a-z0-9_ ]{2,25}?)(?:\s+saying|\s+that|\s+on|\s*[:,]|$)", lower_text)
    if en_match:
        return en_match.group(1).strip()
    return ""


def heuristic_parse_command(command: str, contacts: List[Dict[str, Any]]) -> Dict[str, Any]:
    raw = (command or "").strip()
    # Strip optional wake word prefix like "Nexus," / "নেক্সাস," / "Hey Jarvis,"
    cleaned = re.sub(
        r"^(?:hey\s+|hi\s+)?(?:nexus|নেক্সাস|jarvis|জারভিস|personal\s+assistant)[,:\s]+",
        "",
        raw,
        flags=re.IGNORECASE,
    ).strip() or raw
    lower = cleaned.lower()

    is_voice = any(
        kw in lower
        for kw in ["voice message", "audio message", "voice", "audio", "ভয়েস", "ভয়েস", "অডিও"]
    )
    mode = "voice" if is_voice else "text"
    lang = detect_language(cleaned, "auto")

    channel = "auto"
    if "whatsapp" in lower or "হোয়াটসঅ্যাপ" in lower or "হোয়াটসঅ্যাপ" in lower:
        channel = "whatsapp"
    elif "telegram" in lower or "টেলিগ্রাম" in lower:
        channel = "telegram"
    elif "sms" in lower:
        channel = "sms"
    elif "ntfy" in lower:
        channel = "ntfy"
    elif "phone link" in lower or "companion" in lower:
        channel = "phone_link"

    matched_contact = None
    for c in contacts:
        names = [c.get("name", ""), *(c.get("aliases") or [])]
        for candidate in names:
            cand = str(candidate).strip().lower()
            if cand and cand in lower:
                matched_contact = c
                break
        if matched_contact:
            break

    recipient_hint = _extract_recipient_hint(lower)
    if not matched_contact and (
        "my phone" in lower or "phone" in lower or "ফোন" in lower or "ফোনে" in lower
    ):
        for c in contacts:
            if c.get("isSelfPhone"):
                matched_contact = c
                break
        if not matched_contact and contacts:
            matched_contact = contacts[0]

    # Extract message body after Bangla/English delimiters
    message_text = ""
    bn_en_seps = [
        "তাকে বলো,",
        "তাকে বলো যে",
        "তাকে বলো",
        "তাকে জানাও,",
        "তাকে জানাও",
        "লিখে পাঠাও,",
        "লিখে পাঠাও",
        "বলে দাও,",
        "বলে দাও",
        "বলো যে",
        "বলো,",
        " যে ",
        " বলে ",
        " saying ",
        " tell him ",
        " tell her ",
        " tell them ",
        " that ",
        ":",
    ]
    for sep in bn_en_seps:
        idx = lower.find(sep) if sep.isascii() else cleaned.find(sep)
        if idx != -1:
            after = cleaned[idx + len(sep) :].strip().strip('"').strip("'").strip("।").strip()
            if after:
                message_text = after
                break

    # Detect command-only requests without body (e.g. "আমার বন্ধুকে একটি ভয়েস মেসেজ পাঠাও")
    command_only_pattern = re.search(
        r"(মেসেজ|বার্তা|message|note)\s*(পাঠাও|পাঠিয়ে দাও|দাও|করো|send)\s*[।.!?\s]*$",
        cleaned,
        flags=re.IGNORECASE,
    )
    if not message_text:
        if command_only_pattern and len(cleaned) < 120:
            message_text = ""
        else:
            message_text = cleaned

    needs_message_content = not bool(message_text.strip())
    recipient_label = (
        matched_contact.get("name")
        if matched_contact
        else (recipient_hint or ("My Phone" if contacts else ""))
    )

    return {
        "recipientQuery": recipient_label,
        "matchedContactId": str(matched_contact.get("_id")) if matched_contact and matched_contact.get("_id") else None,
        "messageText": message_text,
        "needsMessageContent": needs_message_content,
        "mode": mode,
        "channel": channel,
        "language": lang,
        "parsedBy": "heuristic",
    }


def parse_voice_command_with_llm(command: str, contacts: List[Dict[str, Any]]) -> Dict[str, Any]:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        return heuristic_parse_command(command, contacts)

    is_groq = api_key.startswith("gsk_")
    base_url = os.getenv("OPENAI_BASE_URL", "").strip() or (
        "https://api.groq.com/openai/v1" if is_groq else "https://api.openai.com/v1"
    )
    raw_model = os.getenv("OPENAI_MODEL", "").strip() or (
        "openai/gpt-oss-120b" if is_groq else "gpt-4o-mini"
    )
    model = "openai/gpt-oss-120b" if is_groq and raw_model.startswith("gpt-") else raw_model

    contacts_summary = [
        {
            "id": str(c.get("_id", "")),
            "name": c.get("name", ""),
            "aliases": c.get("aliases", []),
            "isSelfPhone": bool(c.get("isSelfPhone", False)),
            "preferredChannel": c.get("preferredChannel", "auto"),
        }
        for c in contacts
    ]

    system_prompt = (
        "You are an intent parser for Personal Assistant Voice-to-Phone Messaging. "
        "Strip wake words like 'Nexus' or 'নেক্সাস'. Extract recipientQuery, matchedContactId (from contacts or null), "
        "clean messageText (empty string if user only asked to send a message/voice message without giving content yet), "
        "needsMessageContent (boolean: true if messageText is empty), "
        "mode ('text' or 'voice'), "
        "channel ('auto', 'phone_link', 'telegram', 'ntfy', 'sms', or 'whatsapp'), "
        "and language ('bn' or 'en'). "
        "Respond ONLY with valid JSON: "
        '{"recipientQuery": string, "matchedContactId": string|null, "messageText": string, '
        '"needsMessageContent": boolean, "mode": "text"|"voice", '
        '"channel": "auto"|"phone_link"|"telegram"|"ntfy"|"sms"|"whatsapp", "language": "bn"|"en"}. '
        "Preserve the user's message language naturally (Bangla or English)."
    )

    user_prompt = json.dumps(
        {"voiceCommand": command, "contacts": contacts_summary},
        ensure_ascii=False,
    )

    try:
        resp = requests.post(
            f"{base_url.rstrip('/')}/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": model,
                "temperature": 0.1,
                "max_tokens": 250,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            },
            timeout=15,
        )
        resp.raise_for_status()
        content = resp.json()["choices"][0]["message"]["content"]
        parsed = json.loads(content)
        parsed["parsedBy"] = "llm"
        parsed["needsMessageContent"] = not bool(str(parsed.get("messageText") or "").strip())
        return parsed
    except Exception:
        return heuristic_parse_command(command, contacts)


def _guess_audio_meta(audio_path: str) -> tuple[str, str]:
    ext = Path(audio_path).suffix.lower()
    if ext == ".wav":
        return ("voice-message.wav", "audio/wav")
    if ext == ".ogg":
        return ("voice-message.ogg", "audio/ogg")
    if ext == ".webm":
        return ("voice-message.webm", "audio/webm")
    return ("voice-message.mp3", "audio/mpeg")


def send_via_messaging_service(payload: Dict[str, Any]) -> Dict[str, Any]:
    channel = (payload.get("channel") or "telegram").lower()
    mode = (payload.get("mode") or "text").lower()
    message_text = (payload.get("messageText") or "").strip()
    audio_path = payload.get("audioPath") or ""
    contact = payload.get("contact") or {}
    creds = payload.get("credentials") or {}

    if channel == "telegram":
        bot_token = (creds.get("telegramBotToken") or "").strip()
        chat_id = (contact.get("telegramChatId") or creds.get("telegramChatId") or "").strip()
        if not bot_token or not chat_id:
            return {"success": False, "channel": "telegram", "error": "Telegram Bot Token and Chat ID are required."}

        if mode == "voice" and audio_path and Path(audio_path).exists():
            fname, mime = _guess_audio_meta(audio_path)
            with open(audio_path, "rb") as audio_file:
                resp = requests.post(
                    f"https://api.telegram.org/bot{bot_token}/sendAudio",
                    data={"chat_id": chat_id, "caption": message_text[:1000], "title": "Voice Message"},
                    files={"audio": (fname, audio_file, mime)},
                    timeout=20,
                )
        else:
            resp = requests.post(
                f"https://api.telegram.org/bot{bot_token}/sendMessage",
                json={"chat_id": chat_id, "text": message_text},
                timeout=15,
            )

        if not resp.ok:
            return {"success": False, "channel": "telegram", "error": f"Telegram HTTP {resp.status_code}: {resp.text[:200]}"}
        return {"success": True, "channel": "telegram", "mode": mode, "detail": "Delivered via Telegram Bot API"}

    if channel == "ntfy":
        topic = re.sub(r"^https?://ntfy\.sh/", "", (contact.get("ntfyTopic") or creds.get("ntfyTopic") or "").strip(), flags=re.I)
        if not topic:
            return {"success": False, "channel": "ntfy", "error": "ntfy topic is required."}

        if mode == "voice" and audio_path and Path(audio_path).exists():
            fname, _ = _guess_audio_meta(audio_path)
            with open(audio_path, "rb") as audio_file:
                resp = requests.put(
                    f"https://ntfy.sh/{topic}",
                    headers={
                        "Filename": fname,
                        "Title": "Voice Message",
                        "Priority": "high",
                        "Message": message_text[:200],
                    },
                    data=audio_file,
                    timeout=20,
                )
        else:
            resp = requests.post(
                f"https://ntfy.sh/{topic}",
                headers={"Title": "Personal Message", "Priority": "high", "Content-Type": "text/plain; charset=utf-8"},
                data=message_text.encode("utf-8"),
                timeout=15,
            )
        if not resp.ok:
            return {"success": False, "channel": "ntfy", "error": f"ntfy HTTP {resp.status_code}: {resp.text[:200]}"}
        return {"success": True, "channel": "ntfy", "mode": mode, "detail": "Delivered via ntfy"}

    if channel in ("sms", "whatsapp"):
        sid = (creds.get("twilioAccountSid") or os.getenv("TWILIO_ACCOUNT_SID", "")).strip()
        auth_tok = (creds.get("twilioAuthToken") or os.getenv("TWILIO_AUTH_TOKEN", "")).strip()
        to_num = (contact.get("phoneNumber") or creds.get("phoneNumber") or "").strip()

        if channel == "whatsapp":
            from_num = (creds.get("twilioWhatsAppFrom") or os.getenv("TWILIO_WHATSAPP_FROM", "") or os.getenv("TWILIO_FROM_NUMBER", "")).strip()
            if from_num and not from_num.startswith("whatsapp:"):
                from_num = f"whatsapp:{from_num}"
            if to_num and not to_num.startswith("whatsapp:"):
                to_num = f"whatsapp:{to_num}"
        else:
            from_num = (creds.get("twilioFromNumber") or os.getenv("TWILIO_FROM_NUMBER", "")).strip()

        if not (sid and auth_tok and from_num and to_num):
            return {
                "success": False,
                "channel": channel,
                "error": f"Twilio credentials in backend/.env and recipient phone number are required for {channel.upper()}.",
            }

        auth_b64 = base64.b64encode(f"{sid}:{auth_tok}".encode("utf-8")).decode("ascii")
        resp = requests.post(
            f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
            headers={"Authorization": f"Basic {auth_b64}"},
            data={"To": to_num, "From": from_num, "Body": message_text},
            timeout=15,
        )
        if not resp.ok:
            return {"success": False, "channel": channel, "error": f"Twilio HTTP {resp.status_code}: {resp.text[:200]}"}
        return {"success": True, "channel": channel, "mode": "text", "detail": f"{channel.upper()} sent to {to_num}"}

    return {"success": False, "channel": channel, "error": f"Unsupported Python dispatch channel: {channel}"}


def main() -> int:
    parser = argparse.ArgumentParser(description="NEXUS AI Python Voice-to-Phone Service")
    parser.add_argument("--mode", required=True, choices=["stt", "tts", "parse", "send"])
    parser.add_argument("--audio", default="")
    parser.add_argument("--text", default="")
    parser.add_argument("--lang", default="auto")
    parser.add_argument("--out", default="")
    parser.add_argument("--stdin", action="store_true")
    args = parser.parse_args()

    try:
        if args.mode == "stt":
            result = recognize_speech_from_wav(args.audio, args.lang)
        elif args.mode == "tts":
            result = synthesize_tts_mp3(args.text, args.out, args.lang)
        elif args.mode == "parse":
            payload = json.loads(sys.stdin.read() or "{}") if args.stdin else {"command": args.text, "contacts": []}
            result = parse_voice_command_with_llm(payload.get("command", ""), payload.get("contacts", []))
        elif args.mode == "send":
            payload = json.loads(sys.stdin.read() or "{}") if args.stdin else {}
            result = send_via_messaging_service(payload)
        else:
            result = {"success": False, "error": "Unknown mode"}
    except Exception as exc:
        result = {"success": False, "error": str(exc)}

    sys.stdout.buffer.write(json.dumps(result, ensure_ascii=False).encode("utf-8"))
    sys.stdout.buffer.flush()
    return 0 if result.get("success", True) else 1


if __name__ == "__main__":
    raise SystemExit(main())
