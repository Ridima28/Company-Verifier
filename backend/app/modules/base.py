from ..models import Indicator, ModuleResult


def ind(key, category, title, direction="risk", confidence="weak", detail="", why="", sources=None) -> Indicator:
    return Indicator(key=key, category=category, title=title, direction=direction, confidence=confidence,
                     detail=detail, why=why, source_ids=sources or [])


def result(name, status="ok", note="", data=None, indicators=None) -> ModuleResult:
    return ModuleResult(name=name, status=status, note=note, data=data or {}, indicators=indicators or [])
