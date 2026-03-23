import base64
import hashlib
import json
import os
import secrets
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import Body, FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field


app = FastAPI(title="vars-api", version="1.0.0")

STATIC_DIR = Path(__file__).parent / "static"
DATA_DIR = Path(os.getenv("DATA_DIR", "/data/projects"))
COMMENTS_DIR = Path(os.getenv("COMMENTS_DIR", str(DATA_DIR.parent / "project-comments")))
PASSWORD_FILE = Path(os.getenv("AUTH_PASSWORD_FILE", "/data/auth/password.json"))
PBKDF2_ITERATIONS = 390000


class ProjectPayload(BaseModel):
    content: dict[str, Any]
    comments: dict[str, str] = Field(default_factory=dict)
    updated_at: str | None = None
    exists: bool = False


class RenameProjectPayload(BaseModel):
    name: str


def auth_mode() -> str:
    if os.getenv("AUTH_TOKEN", "").strip():
        return "env"
    if PASSWORD_FILE.exists():
        return "password"
    return "setup"


def is_auth_configured() -> bool:
    return auth_mode() != "setup"


def validate_password(password: str) -> str:
    cleaned = password.strip()
    if len(cleaned) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
    if len(cleaned) > 256:
        raise HTTPException(status_code=400, detail="Password is too long")
    return cleaned


def password_from_body(body: dict[str, Any]) -> str:
    value = body.get("password", body.get("token", ""))
    return str(value).strip()


def extract_bearer_password(authorization: str | None) -> str:
    if not authorization:
        return ""
    prefix = "Bearer "
    if not authorization.startswith(prefix):
        return ""
    return authorization[len(prefix) :]


def derive_password_hash(password: str, salt: bytes, iterations: int) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)


def hash_password(password: str) -> dict[str, Any]:
    salt = secrets.token_bytes(16)
    derived = derive_password_hash(password, salt, PBKDF2_ITERATIONS)
    return {
        "algorithm": "pbkdf2_sha256",
        "iterations": PBKDF2_ITERATIONS,
        "salt": base64.b64encode(salt).decode("ascii"),
        "hash": base64.b64encode(derived).decode("ascii"),
        "created_at": utc_now_iso(),
    }


def read_password_record() -> dict[str, Any]:
    if not PASSWORD_FILE.exists():
        raise RuntimeError("Password file is missing")

    try:
        payload = json.loads(PASSWORD_FILE.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"Invalid password file: {exc.msg}") from exc

    if not isinstance(payload, dict):
        raise RuntimeError("Password file must be a JSON object")

    required_fields = {"algorithm", "iterations", "salt", "hash"}
    if not required_fields.issubset(payload):
        raise RuntimeError("Password file is missing required fields")

    return payload


def write_password_record(password: str) -> None:
    PASSWORD_FILE.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(hash_password(password), ensure_ascii=False, indent=2) + "\n"
    PASSWORD_FILE.write_text(payload, encoding="utf-8")
    try:
        PASSWORD_FILE.chmod(0o600)
    except OSError:
        pass


def verify_password(password: str) -> bool:
    env_token = os.getenv("AUTH_TOKEN", "").strip()
    if env_token:
        return secrets.compare_digest(password, env_token)

    if not PASSWORD_FILE.exists():
        return False

    payload = read_password_record()
    if payload.get("algorithm") != "pbkdf2_sha256":
        raise RuntimeError("Unsupported password algorithm")

    iterations = int(payload["iterations"])
    salt = base64.b64decode(payload["salt"])
    expected = base64.b64decode(payload["hash"])
    actual = derive_password_hash(password, salt, iterations)
    return secrets.compare_digest(actual, expected)

def check_auth(authorization: str | None) -> None:
    if not is_auth_configured():
        raise HTTPException(status_code=503, detail="Password is not set yet")

    password = extract_bearer_password(authorization)
    if not password or not verify_password(password):
        raise HTTPException(status_code=401, detail="Unauthorized")


def validate_project_name(project: str) -> str:
    cleaned = project.strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Project name is required")
    if len(cleaned) > 64:
        raise HTTPException(status_code=400, detail="Project name is too long")
    allowed = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_")
    if any(ch not in allowed for ch in cleaned):
        raise HTTPException(
            status_code=400,
            detail="Project name may contain only letters, numbers, dash and underscore",
        )
    return cleaned


def project_path(project: str) -> Path:
    return DATA_DIR / f"{project}.json"


def project_comments_path(project: str) -> Path:
    return COMMENTS_DIR / f"{project}.json"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def normalize_project_content(
    content: Any,
    *,
    error_status_code: int = 400,
    error_detail: str = "Project JSON must be an object",
) -> dict[str, Any]:
    if not isinstance(content, dict):
        raise HTTPException(status_code=error_status_code, detail=error_detail)
    return content


def normalize_project_comments(
    comments: Any,
    *,
    error_status_code: int = 400,
    error_detail: str = "Project comments must be an object",
) -> dict[str, str]:
    if comments is None:
        return {}

    if not isinstance(comments, dict):
        raise HTTPException(status_code=error_status_code, detail=error_detail)

    normalized: dict[str, str] = {}
    for raw_name, raw_comment in comments.items():
        name = str(raw_name).strip()
        if not name:
            continue

        comment = raw_comment if isinstance(raw_comment, str) else str(raw_comment)
        if not comment.strip():
            continue

        normalized[name] = comment

    return normalized


def read_project_comments(project: str) -> dict[str, str]:
    path = project_comments_path(project)
    if not path.exists():
        return {}

    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=500, detail=f"Invalid comments JSON: {exc.msg}") from exc

    return normalize_project_comments(
        payload,
        error_status_code=500,
        error_detail="Stored project comments must be an object",
    )


def extract_stored_project_data(payload: Any) -> tuple[dict[str, Any], dict[str, str]]:
    if (
        isinstance(payload, dict)
        and "content" in payload
        and set(payload).issubset({"content", "comments"})
        and isinstance(payload.get("content"), dict)
        and isinstance(payload.get("comments", {}), dict)
    ):
        content = normalize_project_content(
            payload.get("content", {}),
            error_status_code=500,
            error_detail="Stored project content must be an object",
        )
        comments = normalize_project_comments(
            payload.get("comments", {}),
            error_status_code=500,
            error_detail="Stored embedded comments must be an object",
        )
        return content, comments

    content = normalize_project_content(
        payload,
        error_status_code=500,
        error_detail="Stored project JSON must be an object",
    )
    return content, {}


def migrate_project_storage(project: str, content: dict[str, Any], comments: dict[str, str]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    path = project_path(project)
    normalized = json.dumps(content, ensure_ascii=False, indent=2) + "\n"
    path.write_text(normalized, encoding="utf-8")
    write_project_comments(project, comments)


def migrate_embedded_project_files() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    for path in DATA_DIR.glob("*.json"):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue

        if not isinstance(payload, dict):
            continue

        try:
            content, embedded_comments = extract_stored_project_data(payload)
        except HTTPException:
            continue

        if embedded_comments:
            migrate_project_storage(path.stem, content, embedded_comments)


def read_project(project: str) -> ProjectPayload:
    path = project_path(project)
    if not path.exists():
        return ProjectPayload(content={}, comments={}, updated_at=None, exists=False)

    try:
        content = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=500, detail=f"Invalid JSON in stored file: {exc.msg}") from exc

    content, embedded_comments = extract_stored_project_data(content)
    comments = read_project_comments(project)
    if not comments and embedded_comments:
        comments = embedded_comments
        migrate_project_storage(project, content, comments)

    updated_at = datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc).replace(
        microsecond=0
    ).isoformat()
    return ProjectPayload(content=content, comments=comments, updated_at=updated_at, exists=True)


def write_project_comments(project: str, comments: dict[str, str]) -> None:
    path = project_comments_path(project)

    if not comments:
        if path.exists():
            path.unlink()
        return

    COMMENTS_DIR.mkdir(parents=True, exist_ok=True)
    normalized = json.dumps(comments, ensure_ascii=False, indent=2) + "\n"
    path.write_text(normalized, encoding="utf-8")


def write_project(project: str, content: dict[str, Any], comments: dict[str, str] | None = None) -> ProjectPayload:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    path = project_path(project)
    normalized = json.dumps(content, ensure_ascii=False, indent=2) + "\n"
    path.write_text(normalized, encoding="utf-8")
    if comments is not None:
        write_project_comments(project, comments)
    return read_project(project)


def require_existing_project(project: str) -> Path:
    path = project_path(project)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Project not found")
    return path


@app.on_event("startup")
def startup_check() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    COMMENTS_DIR.mkdir(parents=True, exist_ok=True)
    PASSWORD_FILE.parent.mkdir(parents=True, exist_ok=True)
    migrate_embedded_project_files()
    if auth_mode() == "password":
        read_password_record()


@app.get("/health")
def healthcheck() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/")
def ui_index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/v1/auth/status")
def auth_status() -> dict[str, Any]:
    return {
        "configured": is_auth_configured(),
        "mode": auth_mode(),
    }


@app.post("/api/v1/auth/setup")
def setup_password(body: dict[str, Any] = Body(...)) -> dict[str, bool]:
    if is_auth_configured():
        raise HTTPException(status_code=409, detail="Password is already configured")

    password = validate_password(password_from_body(body))
    write_password_record(password)
    return {"ok": True}


@app.post("/api/v1/auth/login")
def login(body: dict[str, Any] = Body(...)) -> dict[str, bool]:
    if not is_auth_configured():
        raise HTTPException(status_code=409, detail="Password is not set yet")

    password = password_from_body(body)
    if not verify_password(password):
        raise HTTPException(status_code=401, detail="Unauthorized")
    return {"ok": True}


@app.get("/api/v1/projects")
def list_projects(authorization: str | None = Header(default=None)) -> dict[str, list[str]]:
    check_auth(authorization)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    projects = sorted(path.stem for path in DATA_DIR.glob("*.json"))
    return {"projects": projects}


@app.get("/api/v1/projects/{project}")
def get_project(project: str, authorization: str | None = Header(default=None)) -> dict[str, Any]:
    check_auth(authorization)
    project = validate_project_name(project)
    require_existing_project(project)
    payload = read_project(project)
    return payload.model_dump()


@app.put("/api/v1/projects/{project}")
def update_project(
    project: str,
    body: dict[str, Any] = Body(...),
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    check_auth(authorization)
    project = validate_project_name(project)

    if "content" in body or "comments" in body:
        content = normalize_project_content(body.get("content", {}))
        comments = normalize_project_comments(body.get("comments", {}))
    else:
        content = normalize_project_content(body)
        comments = None

    payload = write_project(project, content, comments)
    return payload.model_dump()


@app.post("/api/v1/projects/{project}/rename")
def rename_project(
    project: str,
    body: RenameProjectPayload,
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    check_auth(authorization)
    project = validate_project_name(project)
    new_name = validate_project_name(body.name)

    if project == new_name:
        return read_project(project).model_dump()

    source = require_existing_project(project)
    target = project_path(new_name)
    if target.exists():
        raise HTTPException(status_code=409, detail="Project already exists")

    source.rename(target)
    source_comments = project_comments_path(project)
    target_comments = project_comments_path(new_name)
    if source_comments.exists():
        COMMENTS_DIR.mkdir(parents=True, exist_ok=True)
        source_comments.rename(target_comments)

    return read_project(new_name).model_dump()


@app.delete("/api/v1/projects/{project}")
def delete_project(project: str, authorization: str | None = Header(default=None)) -> dict[str, bool]:
    check_auth(authorization)
    project = validate_project_name(project)
    path = require_existing_project(project)
    path.unlink()
    comments_path = project_comments_path(project)
    if comments_path.exists():
        comments_path.unlink()
    return {"ok": True}


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
