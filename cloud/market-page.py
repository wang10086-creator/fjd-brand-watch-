"""Conservative primary-product extraction. No network or model-generated evidence."""
import json,re,sys
from urllib.parse import urljoin,urlsplit,urlunsplit
from lxml import html

def text(node): return ' '.join(node.text_content().split())
def clean_url(value,base):
    u=urlsplit(urljoin(base,value))
    return urlunsplit((u.scheme,u.netloc,u.path,u.query,'')) if u.scheme in ('http','https') and not u.username else ''
def extract_seller_name(tree,raw_scripts):
    rec_re=re.compile(r'recommend|related|suggest|advert|(?:^|[ _-])reviews?(?:$|[ _-])|猜你喜欢|相关推荐',re.I)
    def in_rec(node):
        cur=node
        while cur is not None:
            if rec_re.search(str(cur.get('id',''))+' '+str(cur.get('class',''))): return True
            cur=cur.getparent()
        return False
    for xp in (
        '//*[@itemprop="seller"]//*[@itemprop="name"]',
        '//*[@itemprop="seller"]',
        '//*[contains(@class,"slogo-shopname") or contains(@class,"shop-name") or contains(@class,"shopName") or contains(@class,"shop-title") or contains(@class,"shopHeader") or contains(@class,"J-hove-wrap") or @id="shop-info" or @id="shopName" or contains(@clstag,"shopname") or contains(@clstag,"shangjia")]'
    ):
        for node in tree.xpath(xp):
            if in_rec(node): continue
            for anchor in node.xpath('.//a[@title or normalize-space()]'):
                if in_rec(anchor): continue
                val=(anchor.get('title') or text(anchor)).strip()
                if 2<=len(val)<=80: return val
            val=(node.get('content') or node.get('title') or text(node)).strip()
            if 2<=len(val)<=80: return val
    script_re=re.compile(r'(?:["\']|\b)(?:shopName|venderName|sellerNick|shopTitle)(?:["\'])?\s*[:=]\s*(?:"((?:\\.|[^"\\]){2,300})"|\'((?:\\.|[^\'\\]){2,300})\')')
    for blob in raw_scripts:
        for m in script_re.finditer(blob):
            raw=m.group(1) if m.group(1) is not None else m.group(2)
            try:
                val=str(json.loads('"'+raw.replace('"','\\"')+'"') if m.group(1) is None else json.loads('"'+raw+'"')).strip()
                if 2<=len(val)<=80: return val
            except (ValueError,TypeError): pass
    return ''

def parse(source,url):
    tree=html.fromstring(source);products=[]
    titles=tree.xpath('//title')
    page_title=text(titles[0])[:300] if titles else ''
    raw_scripts=[s.text or '' for s in tree.xpath('//script')]
    dom_seller_name=extract_seller_name(tree,raw_scripts)
    for script in tree.xpath('//script[@type="application/ld+json"]'):
        try:
            data=json.loads(script.text or '')
            def visit(v):
                if isinstance(v,list):
                    for x in v:visit(x)
                elif isinstance(v,dict):
                    if v.get('@type')=='Product': products.append(v)
                    if '@graph' in v:visit(v['@graph'])
            visit(data)
        except (ValueError,TypeError): pass
    for n in list(tree.xpath('//script|//style|//nav|//footer|//header|//aside|//form[@role="search"]')):
        if n.getparent() is not None:n.getparent().remove(n)
    for n in list(tree.iter()):
        if n.getparent() is not None and re.search(r'recommend|related|suggest|advert|(?:^|[ _-])reviews?(?:$|[ _-])|猜你喜欢|相关推荐',str(n.get('id',''))+' '+str(n.get('class','')),re.I):n.getparent().remove(n)
    for heading in list(tree.xpath('//h2|//h3|//h4')):
        if re.search(r'recommend|related products|you may also|customers also|猜你喜欢|相关推荐|评价',text(heading),re.I):
            parent=heading.getparent()
            if parent is not None and parent.tag in ('section','div','aside') and not parent.xpath('.//h1') and parent.getparent() is not None:parent.getparent().remove(parent)
    # Observed Rakuten legacy templates: the primary item has no h1. Require
    # visible name + matching Product metadata + URL-bound SKU, never a sidebar.
    rakuten=None;u=urlsplit(url);parts=u.path.strip('/').split('/')
    if u.hostname=='item.rakuten.co.jp' and len(parts)==2 and parts[1]!='c':
        regions=tree.xpath('//*[@id="pagebody" and (@itemtype="http://schema.org/Product" or @itemtype="https://schema.org/Product")]')
        if len(regions)==1:
            r=regions[0];names=r.xpath('.//*[@id="item-name-area"]')
            if len(names)==1:
                n=names[0];meta=n.xpath('.//*[@itemprop="name"]/@content');skus=n.xpath('.//*[@itemprop="sku"]/@content');visible=n.xpath('.//b|.//h1|.//h2')
                shown=[text(v) for v in visible if text(v)]
                if len(meta)==1 and skus==[parts[0]+':'+parts[1]] and len(shown)==1 and meta[0].startswith(shown[0]):
                    imgs=[clean_url(x,url) for x in r.xpath('.//*[@itemprop="image"]/@content')]
                    if len(imgs)==1 and imgs[0]:rakuten={'title':shown[0],'sku':skus[0],'images':imgs,'body':' '.join([shown[0],*n.xpath('.//*[@itemprop="description"]/@content'),*map(text,r.xpath('.//*[@itemprop="offers"]'))])}
    regions=tree.xpath('//*[@itemtype="https://schema.org/Product" or @itemtype="http://schema.org/Product"]|//main|//*[@id="product-detail" or @id="productDetails"]')
    primary=next((n for n in regions if (n.get('itemtype') or n.get('id') in ('product-detail','productDetails')) and len(n.xpath('.//h1'))==1),next((n for n in regions if n.tag=='main'),tree))
    headings=primary.xpath('.//h1'); title=text(headings[0]) if len(headings)==1 else ''
    body=text(primary)[:16000]
    aligned=[p for p in products if title and str(p.get('name','')).strip().casefold()==title.casefold() and clean_url(p.get('url') or p.get('@id') or '',url)==url and (p.get('url') or p.get('@id'))]
    product=aligned[0] if len(aligned)==1 else {}
    images=[clean_url(n.get('data-src') or n.get('src',''),url) for n in primary.xpath('.//img[@src or @data-src]')];images=list(dict.fromkeys(x for x in images if x))[:20]
    sku=str(product.get('sku') or product.get('productID') or '')[:120]
    ids=primary.xpath('.//*[@itemprop="sku" or @itemprop="productID"]')
    if not sku and len(ids)==1:sku=str(ids[0].get('content') or text(ids[0]))[:120]
    if rakuten:title,body,images,sku=rakuten['title'],rakuten['body'],rakuten['images'],rakuten['sku']
    identity=bool(sku)
    raw_offers=product.get('offers')
    offer_list=raw_offers if isinstance(raw_offers,list) else [raw_offers] if isinstance(raw_offers,dict) else []
    seller=next((o.get('seller') for o in offer_list if isinstance(o,dict) and isinstance(o.get('seller'),dict)),None)
    seller_url=clean_url(seller.get('url') or seller.get('@id'),url) if isinstance(seller,dict) and (seller.get('url') or seller.get('@id')) else ''
    seller_name=(str(seller.get('name') or '').strip() if isinstance(seller,dict) and seller.get('name') else dom_seller_name)[:120]
    # Platform path is supporting evidence, never a sufficient classification alone.
    catalog_url=bool(re.search(r'/(?:pic|pics|kq|hprm|jiage|hotitem|cppf|list/product|clist|zhuanti|showroom|listings|filter|brands|impcat|pros/list)(?:/|$)',url,re.I))
    path=bool(not catalog_url and re.search(r'/dp/[A-Z0-9]{10}|/itm/\d+|/item/[^/]+/[^/]+|/\d+\.html|/p/[A-Z]{2,4}\d+|/ML[A-Z]-\d+',url,re.I))
    purchase=bool(re.search(r'add to cart|buy now|加入购物车|立即购买|カートに入れる|comprar|询价',body,re.I))
    description=bool(primary.xpath('.//*[@itemprop="description"]')) or len(body)>150
    listing_heading=bool(re.search(r'^(?:search results?|category|catalog|all products|搜索|分类|検索|商品一覧)|(?:圖片|图片|商務搜索|商务搜索|聚合专区|厂家比价|\b\d+\s+listings\b)',title,re.I))
    detail=bool(title and not catalog_url and not listing_heading and images and (product and (identity or product.get('offers') or product.get('description')) or identity and (description or purchase) or path and purchase and len(primary.xpath('.//article'))<=1))
    candidates=[]
    if not detail:
        for a in primary.xpath('.//a[@href]'):
            href=clean_url(a.get('href'),url)
            if a.get('rel') in ('next','prev') or re.search(r'pagination|sort|sponsored|advert',a.get('class',''),re.I):continue
            if not href or re.search(r'/(?:login|signin|cart|checkout|account)(?:[/?]|$)',href,re.I):continue
            parent=a.getparent();card=parent;found=False
            for _ in range(3):
                if card is None:break
                if card.tag in ('li','article') or re.search(r'product|item-card|search-result',card.get('class',''),re.I):
                    found=True;break
                card=card.getparent()
            # Legacy shop product grid uses table cells inside risFil. Exclude
            # shop/category/navigation targets even when they live in this grid.
            if not found and u.hostname=='item.rakuten.co.jp' and a.xpath('ancestor::*[@id="risFil"]'):
                target=urlsplit(href);target_parts=target.path.strip('/').split('/')
                cells=a.xpath('ancestor::td[1]')
                if target.hostname==u.hostname and len(target_parts)==2 and target_parts[0]==parts[0] and target_parts[1]!='c' and cells:
                    card=cells[0];found=True
            if not found or card is None or len(card.xpath('.//a[@href]'))>8:continue
            label=(text(card)+' '+' '.join(card.xpath('.//img/@alt')))[:1500]
            if a.xpath('.//img') or text(a):candidates.append({'url':href,'text':label,'path':'product-card/a'})
    unique={x['url']:x for x in candidates if x['url']!=url}
    list_signal=bool(catalog_url or re.search(r'search|category|catalog|store|shop|検索|搜索|分类|图片|圖片|批发|商務搜索|商务搜索',url+' '+body[:200],re.I))
    return {'type':'detail' if detail else 'list' if len(unique)>=2 and list_signal else 'unconfirmed','title':title,'pageTitle':page_title,'content':body,'truncated':False if rakuten else len(text(primary))>16000,'imageUrls':images,'sku':sku,'sellerUrl':seller_url,'sellerName':seller_name,'candidates':list(unique.values()),'signals':{'alignedProduct':bool(product),'identity':identity,'path':path,'purchase':purchase,'description':description,'rakutenPrimary':bool(rakuten)},'parserVersion':2 if rakuten else 1}
if __name__=='__main__':
    value=json.load(sys.stdin)
    print(json.dumps(parse(value['html'],value['url']),ensure_ascii=False))
