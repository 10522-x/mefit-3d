# MakeHuman CC0 Source Assets

The selected clothing, footwear, and hair files were extracted from the MakeHuman System Assets CC0 archive. Each selected `.mhclo` file identifies the asset as CC0 and lists its source attribution. The CC0 1.0 legal code is included in `CC0-1.0.txt`.

The canonical `hm08_base.obj` used to evaluate the clothing files comes from MPFB2 at commit `232321450cb8f1090efb30dd70465c6749dc94d6`. Its source file also identifies the mesh as CC0.

The build script reads these checked-in inputs and the MB-Lab pack in `public/assets/mblab/`:

```powershell
python scripts/build-cc0-garment-pack.py
```
