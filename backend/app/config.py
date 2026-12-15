from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    api_token: str = "dev-token-change-me"
    allowed_origins: str = ""
    llm_provider: str = ""  # gemini | anthropic | none (default: auto)
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    search_provider: str = ""  # serper | tavily | brave (default: auto)
    serper_api_key: str = ""
    tavily_api_key: str = ""
    google_safe_browsing_key: str = ""
    virustotal_api_key: str = ""
    companies_house_api_key: str = ""
    opencorporates_api_token: str = ""
    sec_user_agent: str = "CompanyVerifier you@example.com"
    http_timeout: float = 12.0
    search_min_interval: float = 1.1  # Brave free tier = 1 req/s
    job_ttl_seconds: int = 3600
    weights_file: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()
