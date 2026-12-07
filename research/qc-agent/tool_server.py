"""Local stdio MCP server with three read-only tools and a fixed fixture."""
import argparse

from mcp.server.fastmcp import FastMCP

from checks import CheckSession
from fixtures import generate


def create_server(case_id):
    data, _ = generate(case_id)
    session = CheckSession(data)
    server = FastMCP("microscopy-qa")

    @server.tool()
    def inspect_manifest() -> dict:
        """Check sample IDs, recorded pixel pitch, and acquisition units."""
        return session.inspect_manifest()

    @server.tool()
    def inspect_assets() -> dict:
        """Check image inventory. Retry once when the result says retryable."""
        return session.inspect_assets()

    @server.tool()
    def inspect_registration() -> dict:
        """Check mask overlap and reconcile grid origin metadata from independent records."""
        return session.inspect_registration()

    return server


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("case_id")
    options = parser.parse_args()
    create_server(options.case_id).run(transport="stdio")
