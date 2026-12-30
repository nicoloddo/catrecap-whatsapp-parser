// Hand-written patterns for WhatsApp's system wording and its variants, one block per export
// language. Tried on every chat; phrases.js has the exact sentences of many more languages.
//
// Every phrase is a regular-expression fragment matched case-insensitively,
// so write "(?:ha|hai) aggiunto" for variants. Leave out what you don't know:
// a missing key just means that wording isn't recognized in that language.
// rules.js turns these lists into the patterns the parser uses.
//
// events: the words between the actor and the rest of the line.
//   created  "<actor> created this group"          (nothing follows)
//   named    "<actor> created group “Title”"         (title follows)
//   rename   "<actor> changed the subject from “A” to “B”"
//   add / remove  "<actor> added <names>"           (names follow)
//   join / leave / phone / role  "<actor> left"     (the whole rest of the line:
//         write any wording that may follow into the phrase itself)
// Patterns match the whole line, so a member typing "Hai lasciato le chiavi?"
// is not read as "Hai lasciato il gruppo".

export default {
  en: {
    events: {
      created: ['created this group'],
      phone: [
        'changed (?:their|his|her) phone number(?: to a new number)?(?:\\.\\s.*)?',
        'changed to (?:a new number|\\+[\\d\\s()-]+)(?:\\.\\s.*)?',
      ],
      role: ['is now an admin', 'is no longer an admin', 'made .+ an admin', 'dismissed .+ as an admin'],
      named: ['created (?:the )?group'],
      rename: ["changed (?:this |the )?(?:group(?:['’]s)? )?(?:subject|name)"],
      add: ['added'],
      remove: ['removed'],
      join: [
        "joined(?: using (?:this group['’]s|an|the group['’]s) invite link| from the community| via .+)?",
        'was added',
        'were added',
      ],
      leave: ['left(?: the group)?', 'was removed'],
    },
    // Rename wording: "from “A” to “B”".
    from: ['from'],
    to: ['to'],
    // The exporter's own name in the log, and how a list of names is joined.
    self: ['You'],
    // "You’re now an admin" joins the actor and verb; split them for the role pattern.
    rewrites: [["(.+?)['’]re (now|no longer) an admin\\.?", '$1 is $2 an admin']],
    and: ['and'],
    // WhatsApp's anonymous headcount at the end of an add: "and 3 others".
    others: ['(?:and\\s+)?\\d[\\d,.]*\\s+others?'],
    // The opening notice; a hint sentence may follow its period.
    encryption: ['Messages and calls are end[-‑–]to[-‑–]end encrypted'],
    // Shown under Timeline → Other, never counted as messages.
    pinned: ['(?:un)?pinned a message'],
    // Only recognized when the line is labelled with the group's name.
    updated: ['updated .+'],
    // Whole lines; "(?:\\.\\s.*)?" allows a hint such as ". Tap to change." after them.
    notices: [
      '.+ (?:changed|deleted) (?:this|the) group.s (?:icon|description)',
      '.+ changed the group description',
      'New members need admin approval to join this group(?:\\.\\s.*)?',
      '.+ turned (?:on|off) admin approval to join this group(?:\\.\\s.*)?',
      ".+ changed (?:this group['’]s|the group|the) settings(?: (?:to|so) .+)?",
    ],
    // Some exports put the system sentence where the sender goes.
    systemSender: ['changed (?:the |this )?(?:group )?(?:name|subject)', 'created group'],
    media: {
      whole: ['media omitted', 'attached:'],
      kinds: ['image', 'audio', 'sticker', 'video', 'document', 'gif', 'photo', 'contact card'],
      omitted: ['omitted'],
      attached: ['file attached'],
      // Which picture to draw for a placeholder such as "image omitted".
      types: {
        photo: ['image', 'photo'],
        video: ['video'],
        audio: ['audio'],
        sticker: ['sticker'],
        gif: ['gif'],
        document: ['document'],
        contact: ['contact card'],
      },
    },
    // Added at the end of an edited message's text.
    edited: ['This message was edited'],
    // The whole text of a deleted message.
    deleted: ['This message was deleted(?: by (?:an )?admin.*)?', 'You deleted this message'],
    fileName: ['WhatsApp Chat (?:with |- )?'],
  },

  // Italian and Spanish: checked against public exports on GitHub
  // (Android and iPhone), December 2026.
  it: {
    events: {
      created: ['ha creato questo gruppo', 'hai creato questo gruppo'],
      phone: [
        'ha cambiato (?:il (?:suo |proprio )?)?numero(?: di telefono)?(?: (?:in|con) .+?)?(?:\\.\\s.*)?',
      ],
      role: ['è ora un amministratore', 'non è più un amministratore', 'è ora admin'],
      named: ['ha creato il gruppo', 'hai creato il gruppo'],
      rename: ["(?:ha|hai) (?:cambiato|modificato) (?:il nome|l['’]oggetto)(?: del gruppo)?"],
      add: ['(?:ha|hai) aggiunto'],
      remove: ['(?:ha|hai) rimosso'],
      join: [
        'è entrat[oa](?: (?:usando|tramite|con|mediante|dal|dalla|nella|nel) .+)?',
        'si è unit[oa](?: (?:usando|tramite|con|mediante|a|al|alla|dal|dalla) .+)?',
        'ha effettuato l.accesso(?: (?:usando|tramite|con|mediante) .+)?',
        'si è aggiunt[oa]',
      ],
      leave: [
        '(?:ha|hai) abbandonato(?: il gruppo)?',
        '(?:ha|hai) lasciato(?: il gruppo)?',
        'è uscit[oa](?: dal gruppo)?',
      ],
    },
    from: ['da'],
    to: ['in', 'a'],
    self: ['Tu'],
    // Italian drops the subject for your own actions ("Hai aggiunto Clara").
    // Each start is rewritten so the event patterns above can find the actor.
    selfStarts: [
      ['Hai', 'Tu hai'],
      ['Sei entrat[oa]', 'Tu è entrato'],
    ],
    // Whole lines reworded before matching: "Bruno ti ha aggiunto" puts you
    // before the verb, so it becomes "Bruno ha aggiunto Tu".
    rewrites: [
      ['(.+?) ti ha aggiunto\\.?', '$1 ha aggiunto Tu'],
      ['(.+?) ti ha rimosso\\.?', '$1 ha rimosso Tu'],
      ['Ora sei (?:un )?amministratore\\.?', 'Tu è ora un amministratore'],
      ['Non sei più (?:un )?amministratore\\.?', 'Tu non è più un amministratore'],
      ['Sei stat[oa] aggiunt[oa]\\.?', 'Tu si è aggiunto'],
    ],
    and: ['e'],
    others: ['e\\s+(?:altr[ie]\\s+\\d+|\\d+\\s+altr[ie])'],
    encryption: ['I messaggi e le chiamate sono crittografati end[-‑–]to[-‑–]end'],
    pinned: ['(?:ha|hai) fissato un messaggio'],
    notices: [
      "(?:.+ ha|Hai) (?:cambiato|eliminato|modificato) (?:l['’]immagine|la descrizione)(?: (?:del|di questo) gruppo)?",
      '(?:.+ ha|Hai) (?:cambiato|modificato) le impostazioni(?: (?:del|di questo) gruppo)?(?: per .+)?',
      'Per entrare nel gruppo, i nuovi membri devono essere approvati(?: da un amministratore)?(?:\\.\\s.*)?',
      "(?:.+ ha|Hai) (?:attivato|disattivato) l['’]impostazione che richiede l['’]approvazione(?: .+)?",
    ],
    systemSender: ['nome del gruppo', 'creato il gruppo'],
    media: {
      whole: [
        'media omessi',
        'allegato',
        'file multimediale omesso',
        'sticker non incluso',
        'gif esclus[ao]',
      ],
      kinds: [
        'immagine',
        'adesivo',
        'foto',
        'documento',
        'scheda contatto',
        'messaggio (?:video|audio|vocale)',
      ],
      omitted: ['omess[oa]'],
      attached: ['file allegato'],
      types: {
        photo: ['immagine', 'foto'],
        video: ['messaggio video'],
        audio: ['messaggio (?:audio|vocale)'],
        sticker: ['adesivo'],
        document: ['documento'],
        contact: ['scheda contatto'],
      },
    },
    edited: ['Questo messaggio è stato modificato'],
    deleted: ['Questo messaggio è stato eliminato(?: da .+)?', 'Hai eliminato questo messaggio'],
    fileName: ['Chat WhatsApp con '],
  },

  es: {
    events: {
      phone: ['cambió su número(?: de teléfono)?(?: a .+?)?(?:\\.\\s.*)?'],
      role: ['es ahora admin', 'ya no es admin'],
      named: ['creó el grupo'],
      rename: ['cambió el (?:asunto|nombre)(?: del grupo)?'],
      add: ['añadió a'],
      remove: ['eliminó a'],
      // Not "solicitó unirse" (asked to join) or "se unieron" (several people).
      join: ['se unió (?:con|mediante|usando|desde|a través) .+', 'se añadió'],
      leave: ['salió del grupo'],
    },
    from: ['de'],
    to: ['a'],
    self: ['Tú'],
    selfStarts: [
      ['Creaste', 'Tú creó'],
      ['Cambiaste', 'Tú cambió'],
      ['Añadiste a', 'Tú añadió a'],
      ['Eliminaste a', 'Tú eliminó a'],
      ['Saliste del grupo', 'Tú salió del grupo'],
      ['Te uniste', 'Tú se unió'],
      ['Fijaste', 'Tú fijó'],
    ],
    rewrites: [
      ['(.+?) te añadió\\.?', '$1 añadió a Tú'],
      ['(.+?) te eliminó\\.?', '$1 eliminó a Tú'],
      ['Se te añadió(?: al grupo)?\\.?', 'Tú se añadió'],
      // "Se añadió a Ana" (Ana was added) names no one who added her.
      ['Se añadió a (.+?)\\.?', '$1 se añadió'],
      ['Ahora eres admin\\.?(?: del grupo)?\\.?', 'Tú es ahora admin'],
      ['Ya no eres admin\\.?(?: del grupo)?\\.?', 'Tú ya no es admin'],
    ],
    and: ['y'],
    encryption: ['Los mensajes y las llamadas están cifrados de extremo a extremo'],
    pinned: ['fijó un mensaje'],
    notices: [
      '(?:.+ cambió|Cambiaste|Eliminaste) (?:el ícono|la imagen|la descripción)(?: del grupo| de este grupo)?',
      '(?:.+ cambió|Cambiaste) los ajustes(?: del grupo| de este grupo)?(?: para .+)?',
      '.+ solicitó unirse',
      'Cambió tu código de seguridad(?: con .+?)?(?:\\.\\s.*)?',
      // Wording not seen in an export yet: loosely matched.
      'Los nuevos (?:miembros|participantes) (?:necesitan|deben).+aprobaci[oó]n.*',
    ],
    systemSender: ['cambió el (?:nombre|asunto)', 'creó el grupo'],
    media: {
      whole: ['multimedia omitido'],
      kinds: ['imagen(?: del producto)?', 'documento', 'tarjeta de contacto'],
      omitted: ['omitid[oa]'],
      attached: ['archivo adjunto'],
      types: {
        photo: ['imagen'],
        document: ['documento'],
        contact: ['tarjeta de contacto'],
      },
    },
    edited: ['Se editó este mensaje\\.?'],
    deleted: ['Se eliminó este mensaje', 'Este mensaje fue eliminado', 'Eliminaste este mensaje'],
    fileName: ['Chat de WhatsApp con '],
  },
}
