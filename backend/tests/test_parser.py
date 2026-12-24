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

def test_amazon_order_details_and_image():
    html = ('<img src="https://images.example.com/logo.png" alt="Amazon">'
            '<img src="https://m.media-amazon.example/images/I/airdopes.jpg" '
            'alt="boAt Airdopes 141" width="120">'
            '<img src="http://insecure.example/product.jpg" alt="boAt">')
    r = parse_email(
        "Your Amazon order has shipped",
        "Your order of boAt Airdopes 141 True Wireless Earbuds has shipped.\n"
        "Order # 403-1234567-1234567\nSold by: RetailNet\nQuantity: 1\n"
        "Order total: ₹1,299.00\nTracking ID: TBA123456789012\n"
        "Arriving on Friday, 26 Dec\nDispatched from Bengaluru to Chennai",
        "shipment-tracking@amazon.in", html_body=html,
        email_date="2026-12-24T10:00:00+05:30")
    assert r["store"] == "Amazon"
    assert r["item"] == "boAt Airdopes 141 True Wireless Earbuds"
    assert r["order_id"] == "403-1234567-1234567"
    assert r["seller"] == "RetailNet"
    assert r["quantity"] == 1 and r["amount"] == "₹1,299"
    assert "26 Dec" in r["expected_delivery"]
    assert r["email_subject"] == "Your Amazon order has shipped"
    assert r["email_date"].startswith("2026-12-24")
    assert r["product_image_url"].endswith("airdopes.jpg")

def test_flipkart_order_details_cod():
    r = parse_email(
        "Shipped: your Flipkart order",
        "Item: Puma Running Shoes (Size 9)\nOrder ID: OD123456789012345678\n"
        "Seller: Puma India\nQty: 2\nCOD amount: Rs. 2,498\n"
        "Expected delivery by 28 Dec 2026\n"
        "Your package is on the way via Ekart. Tracking ID FMPC1234567890",
        "no-reply@flipkart.com")
    assert r["store"] == "Flipkart" and r["courier"] == "Ekart"
    assert r["item"] == "Puma Running Shoes (Size 9)"
    assert r["order_id"] == "OD123456789012345678"
    assert r["seller"] == "Puma India" and r["quantity"] == 2
    assert r["cod_amount"] == "₹2,498"
    assert "28 Dec 2026" in r["expected_delivery"]

def test_myntra_order_details():
    r = parse_email(
        "Your Myntra order is out for delivery",
        "Product: Roadster Men Cotton T-Shirt\nOrder No: MYNTRA123456\n"
        "Cash on delivery: ₹799\nArriving today\nAWB No: 1234567890123",
        "support@myntra.com")
    assert r["store"] == "Myntra"
    assert r["item"] == "Roadster Men Cotton T-Shirt"
    assert r["order_id"] == "MYNTRA123456"
    assert r["cod_amount"] == "₹799"
    assert r["expected_delivery"] == "Today"

def test_meesho_order_details():
    r = parse_email(
        "Meesho order shipped",
        "Your Meesho parcel containing Floral Cotton Saree is on the way.\n"
        "Order ID: MSH987654321\nQuantity - 1\nTotal amount: INR 499\n"
        "Expected delivery: 30/12/2026\nTracking number: SF123456789",
        "noreply@meesho.com")
    assert r["store"] == "Meesho"
    assert r["item"] == "Floral Cotton Saree"
    assert r["order_id"] == "MSH987654321"
    assert r["amount"] == "₹499"
    assert r["expected_delivery"] == "30/12/2026"

def test_delhivery_names_store_and_item_not_generic():
    r = parse_email(
        "Delhivery shipment update",
        "Your package from Nykaa containing Lakme Lipstick Matte Red "
        "has been dispatched.\nOrder ID: NYK1234567\n"
        "Amount to collect at delivery: ₹450\n"
        "AWB: 2821234567890. Expected delivery by tomorrow",
        "noreply@delhivery.com")
    assert r["courier"] == "Delhivery" and r["store"] == "Nykaa"
    assert r["item"] == "Lakme Lipstick Matte Red"
    assert r["order_id"] == "NYK1234567"
    assert r["cod_amount"] == "₹450"
    assert r["expected_delivery"] == "Tomorrow"

def test_generic_item_is_none():
    r = parse_email("Delhivery update",
                    "Your package has been dispatched. AWB: 2821234567890",
                    "noreply@delhivery.com")
    assert r["item"] is None

def test_signature_and_banner_images_rejected():
    html = ('<img src="https://cdn.example.com/signature.png" alt="Signature" width="200" height="80">'
            '<img src="https://cdn.example.com/hero-banner.jpg" alt="Sale" width="600" height="120">'
            '<img src="https://cdn.example.com/app-store-badge.png" alt="Download app" width="160" height="50">'
            '<img src="https://cdn.example.com/random-photo.jpg" alt="" width="300" height="300">')
    r = parse_email("Delhivery delivered",
                    "Your package was delivered. AWB: 2821234567890",
                    "noreply@delhivery.com", html_body=html)
    assert r["product_image_url"] is None

def test_product_image_needs_context_and_sane_size():
    html = ('<img src="https://cdn.example.com/product/shoe.jpg" alt="Nike Shoes" width="20" height="20">'
            '<img src="https://cdn.example.com/product/shoe-big.jpg" alt="Nike Shoes" width="200" height="200">')
    r = parse_email("Shipped: Nike Shoes",
                    "Your order containing Nike Shoes has shipped. "
                    "AWB: 2821234567890",
                    "noreply@delhivery.com", html_body=html)
    assert r["product_image_url"].endswith("shoe-big.jpg")
