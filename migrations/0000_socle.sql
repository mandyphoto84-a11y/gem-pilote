CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`gem_id` text,
	`user_id` text,
	`action` text NOT NULL,
	`cible_type` text,
	`cible_id` text,
	`quand` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`gem_id`) REFERENCES `gem`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `audit_gem_quand_idx` ON `audit_log` (`gem_id`,`quand`);--> statement-breakpoint
CREATE TABLE `gem` (
	`id` text PRIMARY KEY NOT NULL,
	`nom` text NOT NULL,
	`adresse` text,
	`reglages` text DEFAULT '{}' NOT NULL,
	`cree_le` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `person` (
	`id` text PRIMARY KEY NOT NULL,
	`gem_id` text NOT NULL,
	`prenom` text NOT NULL,
	`nom` text,
	`cree_le` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`gem_id`) REFERENCES `gem`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `person_gem_idx` ON `person` (`gem_id`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`gem_id` text,
	`deux_facteurs_valide` integer DEFAULT false NOT NULL,
	`cree_le` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`derniere_activite` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`expire_le` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`gem_id`) REFERENCES `gem`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `session_user_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`gem_id` text,
	`identifiant` text NOT NULL,
	`nom_affiche` text NOT NULL,
	`role` text NOT NULL,
	`mot_de_passe_hash` text NOT NULL,
	`deux_facteurs_secret` text,
	`deux_facteurs_active` integer DEFAULT false NOT NULL,
	`codes_secours` text,
	`doit_changer_mot_de_passe` integer DEFAULT false NOT NULL,
	`actif` integer DEFAULT true NOT NULL,
	`cree_le` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`gem_id`) REFERENCES `gem`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "user_role_valide" CHECK(role IN ('super_admin', 'admin', 'coordinateur', 'animateur', 'tablette')),
	CONSTRAINT "user_gem_selon_role" CHECK((role = 'super_admin' AND gem_id IS NULL) OR (role <> 'super_admin' AND gem_id IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_identifiant_unique` ON `user` (`identifiant`);--> statement-breakpoint
CREATE INDEX `user_gem_idx` ON `user` (`gem_id`);