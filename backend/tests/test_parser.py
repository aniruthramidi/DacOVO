import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app.parser import parse_email

def test_amazon_shipped():
    r = parse_email("Your Amazon order has shipped",
        "Your order of boAt Airdopes 141 has shipped. Tracking ID: TBA123456789012. Arriving tomorrow.",
        "shipment-tracking@amazon.in")
    assert r["tracking_id"] == "TBA123456789012" and r["courier"] == "Amazon"
    assert r["status"] == "shipped" and "Airdopes" in r["item"]

def test_flipkart_via_ekart():
    r = parse_email("Shipped: your Flipkart order",
        "Item: Puma Running Shoes. Your package is on the way via Ekart. Tracking ID FMPC1234567890",
        "no-reply@flipkart.com")
    assert r["tracking_id"] == "FMPC1234567890" and r["courier"] == "Ekart"

def test_myntra_delivered():
    r = parse_email("Delivered", "Your Myntra order was delivered. AWB No: 1234567890123",
                    "support@myntra.com")
    assert r["status"] == "delivered" and r["tracking_id"] == "1234567890123"

def test_meesho_out_for_delivery():
    r = parse_email("Out for delivery", "Your Meesho parcel is out for delivery. Tracking number: SF123456789",
                    "noreply@meesho.com")
    assert r["status"] == "out_for_delivery" and r["tracking_id"] == "SF123456789"

def test_delhivery_awb():
    r = parse_email("Delhivery shipment update", "AWB: 2821234567890. Your package has been dispatched.",
                    "noreply@delhivery.com")
    assert r["courier"] == "Delhivery" and r["tracking_id"] == "2821234567890"

def test_bluedart():
    r = parse_email("Blue Dart shipment", "Waybill No 12345678901 shipped", "noreply@bluedart.com")
    assert r["courier"] == "Blue Dart" and r["tracking_id"] == "12345678901"

def test_dtdc():
    r = parse_email("DTDC tracking", "Consignment No: D12345678. Out for delivery today.", "noreply@dtdc.com")
    assert r["courier"] == "DTDC" and r["tracking_id"] == "D12345678"
    assert r["status"] == "out_for_delivery"

def test_ekart_bare():
    r = parse_email("Ekart update", "Your shipment FMPC9876543210 is on its way", "noreply@ekartlogistics.com")
    assert r["tracking_id"] == "FMPC9876543210" and r["courier"] == "Ekart"

def test_india_post():
    r = parse_email("India Post", "Tracking ID: EM123456789IN dispatched", "noreply@indiapost.gov.in")
    assert r["tracking_id"] == "EM123456789IN"

def test_no_tracking_returns_none():
    assert parse_email("Sale is live!", "50% off everything today", "promo@shop.com") is None

def test_cities_extracted_with_coordinates():
    r = parse_email("Your order has shipped",
        "Tracking ID: 2821234567890 dispatched from Bengaluru to Chennai, now in Chennai. Delhivery")
    assert r["origin_city"] == "Bengaluru"
    assert r["destination_city"] == "Chennai"
    assert {c["name"] for c in r["cities"]} == {"Bengaluru", "Chennai"}
    assert all("lat" in c and "lng" in c for c in r["cities"])
