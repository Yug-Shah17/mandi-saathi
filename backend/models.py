"""Validate observations at the government API and storage boundaries."""
from datetime import date, datetime
from decimal import Decimal
from zoneinfo import ZoneInfo
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


def market_today():
    return datetime.now(ZoneInfo('Asia/Kolkata')).date()


class Observation(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, allow_inf_nan=False)
    state: str = Field(min_length=1, max_length=100)
    district: str = Field(min_length=1, max_length=100)
    market: str = Field(min_length=1, max_length=150)
    commodity: str = Field(min_length=1, max_length=100)
    variety: str = Field(default='General', max_length=100)
    grade: str = Field(default='FAQ', max_length=100)
    arrival_date: date
    min_price: Decimal = Field(ge=0, le=10000000)
    modal_price: Decimal = Field(gt=0, le=10000000)
    max_price: Decimal = Field(gt=0, le=10000000)

    @field_validator('arrival_date', mode='before')
    @classmethod
    def parse_market_date(cls, value):
        if isinstance(value, str):
            for fmt in ('%d/%m/%Y', '%d-%m-%Y', '%Y-%m-%d'):
                try:
                    return datetime.strptime(value.strip(), fmt).date()
                except ValueError:
                    pass
            raise ValueError('An explicit observation date is required')
        return value

    @model_validator(mode='after')
    def coherent_observation(self):
        if not self.min_price <= self.modal_price <= self.max_price:
            raise ValueError('Expected min <= modal <= max')
        if self.arrival_date > market_today():
            raise ValueError('Observation date cannot be in the future')
        return self


class DemoPrice(BaseModel):
    state: str
    district: str
    market: str
    commodity: str
    variety: str
    modal_price: Decimal = Field(gt=0)
    arrival_date: None = None
    is_demo: Literal[True]


class PriceResponse(BaseModel):
    source: str
    data_status: Literal['live', 'cached', 'stale', 'demo', 'unavailable']
    is_live: bool
    is_demo: bool
    is_stale: bool
    state: str
    district: str
    commodity: str
    unit: str
    fetched_at: str | None
    observation_dates: list[str]
    reason: str | None
    rejected_records: int
    count: int
    persisted: bool = False
    records: list[Observation | DemoPrice]


class ClientError(BaseModel):
    model_config = ConfigDict(extra='forbid')
    kind: Literal['script_error', 'unhandled_rejection']
    script: str = Field(pattern=r'^[A-Za-z0-9_.-]{1,100}$')
    line: int = Field(default=0, ge=0, le=1000000)
    column: int = Field(default=0, ge=0, le=1000000)
