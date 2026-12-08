import importlib.util
import pathlib
import unittest

try:
    import lxml  # noqa: F401
    HAS_LXML = True
except ImportError:
    HAS_LXML = False

ROOT = pathlib.Path(__file__).resolve().parent


def load_market_page():
    spec = importlib.util.spec_from_file_location('market_page', ROOT / 'market-page.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@unittest.skipUnless(HAS_LXML, 'lxml not installed in this environment')
class MarketPageSellerExtractionTests(unittest.TestCase):
    def test_extracts_seller_from_header_jsonld_and_escaped_script_without_polluting_content(self):
        mod = load_market_page()
        jd_html = '''<!doctype html><html><head>
        <title>丰疆智能 P2 - 泓量测量工具专营店 - 京东</title>
        </head><body>
        <header><div class="J-hove-wrap"><a title="泓量测量工具专营店" href="//mall.jd.com/index-1.html">泓量测量工具专营店</a></div></header>
        <main><h1>丰疆智能 P2 手持扫描仪</h1><img src="/p.jpg"><span itemprop="sku">1001</span>
        <div itemprop="description">丰疆智能 P2 三维激光扫描仪详情</div>
        <div class="recommendations"><div class="shop-name">猜你喜欢店铺</div></div></main>
        </body></html>'''
        parsed = mod.parse(jd_html, 'https://item.jd.com/1001.html')
        self.assertEqual(parsed['type'], 'detail')
        self.assertEqual(parsed['sellerName'], '泓量测量工具专营店')
        self.assertIn('泓量测量工具专营店', parsed['pageTitle'])
        self.assertNotIn('猜你喜欢店铺', parsed['content'])

        tmall_script_html = '''<!doctype html><html><head>
        <title>丰疆智能 P2 - 天猫</title>
        <script>window.__DATA__ = {"shopName": "\\u6cd3\\u91cf\\u4e94\\u91d1\\u4e13\\u8425\\u5e97"};</script>
        </head><body>
        <main><h1>丰疆智能 P2 手持扫描仪</h1><img src="/p.jpg"><span itemprop="sku">2002</span>
        <div itemprop="description">丰疆智能 P2 激光雷达</div></main>
        </body></html>'''
        parsed_tmall = mod.parse(tmall_script_html, 'https://detail.tmall.com/item.htm?id=2002')
        self.assertEqual(parsed_tmall['type'], 'detail')
        self.assertEqual(parsed_tmall['sellerName'], '泓量五金专营店')

        rec_only_html = '''<!doctype html><html><head><title>普通商品</title></head><body>
        <main><h1>丰疆智能 P2</h1><img src="/p.jpg"><span itemprop="sku">3003</span>
        <div itemprop="description">第三方普通店铺</div>
        <div class="recommendations"><div class="shop-name">泓量测量工具专营店</div></div></main>
        </body></html>'''
        parsed_rec = mod.parse(rec_only_html, 'https://item.jd.com/3003.html')
        self.assertEqual(parsed_rec['sellerName'], '')


if __name__ == '__main__':
    unittest.main()
