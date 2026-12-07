"""Smoke test a locally running service on a generated held-out field."""
import argparse
import json
from urllib.request import Request, urlopen
from synthetic import render


def query(url):
    image,_=render(2020,"combined")
    payload=json.dumps({"pixels":image.flatten().tolist()}).encode("utf-8")
    with urlopen(Request(url,data=payload,headers={"Content-Type":"application/json"}),timeout=15) as reply:
        return json.load(reply)


if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--url",default="http://127.0.0.1:8000/segment")
    result=query(cli.parse_args().url)
    assert len(result["mask"])==result["width"]*result["height"]
    assert result["foreground_pixels"]==sum(result["mask"])
    print({k:v for k,v in result.items() if k!="mask"})
