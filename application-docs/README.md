# Mount Sinai application documents

One resume and one cover letter, edited in place. Do not create new versions.

- Source of truth: `build_application.py` (edit the text, then run it).
- Run: `python3 -I build_application.py` from this folder.
- Output: overwrites `~/Downloads/Hillary_Esposito_Mount_Sinai_Digital_Product_Designer_Resume.docx` and `..._Cover_Letter.docx`.
- Old versions v13 to v19: `~/Downloads/Mount Sinai old versions/`.

Notes: `../mount-sinai-ai-audit-and-senior-review.md` is the single living status file. Older notes: `archive/`.

## Per-role resumes

`build_role_resumes.py` holds one tailored resume per job ID (the `ROLES` table). Edit that role's entry and rerun: `python3 -I build_role_resumes.py 782373`. Each role writes one file named by its job ID into `~/Downloads/`, so a rebuild overwrites it. Do not add a second entry for the same job ID or a version suffix. Mount Sinai stays in `build_application.py`.

Each build runs `lint_resume.py`, which warns about layouts an applicant tracking system may not read (tables, columns, text boxes, images, header/footer text). Run it alone on any resume: `python3 -I lint_resume.py file.docx`.
