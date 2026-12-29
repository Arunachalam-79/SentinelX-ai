"""Prints the current 6-digit code for the DEMO admin account (admin@sentinelx.demo).
The secret below is a public demo value. Never reuse it anywhere real."""
import pyotp
print(pyotp.TOTP("JBSWY3DPEHPK3PXP").now())
