# dmgbuild settings. Keep the two icons on either side of the drag arrow.
import os

app = defines["app"]
name = os.path.basename(app)
format = "UDZO"
filesystem = "HFS+"
files = [app]
symlinks = {"Applications": "/Applications"}
icon = os.path.abspath("desktop/pae.icns")
background = defines["background"]
window_rect = ((160, 160), (600, 346))
show_status_bar = False
show_tab_view = False
show_toolbar = False
show_pathbar = False
show_sidebar = False
default_view = "icon-view"
arrange_by = None
icon_size = 92
text_size = 13
icon_locations = {name: (145, 180), "Applications": (455, 180)}
# Leave the app's Finder attributes untouched after signing.
