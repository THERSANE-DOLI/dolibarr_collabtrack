# COLLABTRACK FOR [DOLIBARR ERP & CRM](https://www.dolibarr.org)
## CollabTrack - Track active users on documents

**CollabTrack** is a module for Dolibarr ERP/CRM that allows you to see in real time which users are currently viewing or editing a document. It enhances collaboration by providing live visibility into shared document access.

### ✅ Features:
- Real-time display of users active on a document
- Shows type of interaction (viewing, editing, etc.)
- Improves collaboration and reduces edit conflicts
- Seamless integration with Dolibarr UI

### Block of the people present

- Shown with the picto of a document, on the left above the bubble of DoliTalk; dragged by its grip to another place
  (kept for each user, double click on the grip to put it back). Never at the bottom right: the sticky buttons of
  Dolibarr are there.
- Help of a portrait: name, reading or editing, since when. Editing: an orange ring and a pencil that writes once, then
  the ring breathes every 20 s (no movement when the system asks for less motion). Editing means the form of the card
  or of a line, a field edited in place (`edit_*`), a new document (`create`).
- With DoliTalk (`Dolibarr.tools.talk`): a click on a portrait opens his direct conversation, and a small bubble shows
  when he wrote you a message not read (`unreadFrom()`, event `dolitalk:unread`).

### 🔧 Requirements:
- Dolibarr version 20.0 or later

### 🚀 Installation:
1. Copy the `collabtrack` folder into your Dolibarr instance under `/htdocs/custom/`.
2. Enable the module from the admin interface.

Other external modules are available on [Dolistore.com](https://www.dolistore.com).

## Translations

Translations can be completed manually by editing files in the module directories under `langs`.

## Installation

Prerequisites: You must have Dolibarr ERP & CRM software installed. You can download it from [Dolistore.org](https://www.dolibarr.org).
You can also get a ready-to-use instance in the cloud from https://saas.dolibarr.org


### From the ZIP file and GUI interface

If the module is a ready-to-deploy zip file, so with a name `module_xxx-version.zip` (e.g., when downloading it from a marketplace like [Dolistore](https://www.dolistore.com)),
go to menu `Home> Setup> Modules> Deploy external module` and upload the zip file.

### Final steps

Using your browser:

  - Log into Dolibarr as a super-administrator
  - Go to "Setup"> "Modules"
  - You should now be able to find and enable the module

## Licenses

### Main code

GPLv3 or (at your option) any later version. See file COPYING for more information.

### Documentation

All texts and readme's are licensed under [GFDL](https://www.gnu.org/licenses/fdl-1.3.en.html).
