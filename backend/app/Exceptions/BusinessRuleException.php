<?php

namespace App\Exceptions;

use RuntimeException;

/**
 * An "expected" refusal (golden rule 14): the message is shown to a person,
 * word for word, so it must be a complete sentence.
 */
class BusinessRuleException extends RuntimeException
{
    public function __construct(string $message, public readonly int $status = 422)
    {
        parent::__construct($message);
    }
}
