#!/usr/bin/env python3
"""Verify Gmail SMTP access before enabling Ocarine email registration."""

import getpass
import json
import os
from pathlib import Path
import re
import smtplib
import ssl
import sys
import tempfile

CONFIG = Path(__file__).resolve().parents[1] / "data" / "email-registration.json"
HOST = "smtp.gmail.com"
PORT = 465


class PasswordFormatError(ValueError):
    pass


def configure(path, address, password):
    if not re.fullmatch(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", address):
        raise ValueError("Проверьте адрес отправителя.")
    password = "".join(password.split())
    if not re.fullmatch(r"[a-zA-Z0-9]{16}", password):
        raise PasswordFormatError(
            f"Получено {len(password)} символов без пробелов. "
            "Нужны 16 латинских букв или цифр из пароля приложения Google."
        )
    with smtplib.SMTP_SSL(HOST, PORT, context=ssl.create_default_context(), timeout=12) as smtp:
        smtp.login(address, password)

    settings = dict(enabled=True, host=HOST, port=PORT, username=address, password=password)
    settings["from"] = address
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, mode="w", delete=False) as tmp:
        name = Path(tmp.name)
    try:
        name.write_text(json.dumps(settings, indent=2) + "\n")
        os.replace(name, path)
    finally:
        name.unlink(missing_ok=True)


if __name__ == "__main__":
    if not sys.stdin.isatty():
        sys.exit("Запустите настройку в интерактивном терминале.")
    print("После проверки Gmail регистрация по почте станет доступна посетителям Ocarine.")
    try:
        address = input("Адрес Gmail: ").strip()
        while True:
            try:
                configure(CONFIG, address, getpass.getpass("Пароль приложения Google (ввод скрыт): "))
                break
            except PasswordFormatError as error:
                print(error)
                print("Повторите ввод или нажмите Ctrl+C для выхода.")
    except (KeyboardInterrupt, EOFError):
        sys.exit("Настройка отменена.")
    except ValueError as error:
        sys.exit(str(error))
    except smtplib.SMTPAuthenticationError:
        sys.exit("Gmail отклонил вход. Проверьте адрес и пароль приложения.")
    except OSError:
        sys.exit("Настройка не завершена. Проверьте подключение к Gmail и права на папку data.")
    print("Gmail подключён. Обновите страницу входа Ocarine.")
