import vision


def test_contract_version_is_an_integer():
    # SPEC.md C-2: "v" is an integer contract version.
    assert isinstance(vision.CONTRACT_VERSION, int)
