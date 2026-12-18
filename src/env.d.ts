/// <reference types="astro/client" />

declare namespace App {
	interface Locals {
		/** The signed-in user on server-rendered requests, otherwise null. */
		user: import('@/lib/server/auth').User | null;
	}
}
