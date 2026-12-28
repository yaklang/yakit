# Local TLS test fixture

This certificate and private key were generated solely for the loopback HTTPS tests.
They are intentionally public test data, not production credentials. Never use them
outside these tests or install them into a system trust store. The tests bind only
to 127.0.0.1 and explicitly configure trust for the test certificate.
